// 훈련 미니게임 4종. 결과 등급에 따라 그 훈련의 능력치 상승량이 달라집니다.
//   S ×1.5 / A ×1.25 / B ×1.0 / C ×0.8   (건너뛰면 B)
// 능력치가 오르면 난이도 단계(LV.1~4)가 올라 더 빠르고 방해물이 많아집니다. 등급과 배율 기준은 그대로입니다.
import { openModal } from "./modals.js";
import { sfx } from "./sfx.js";

export const GRADES = { S: 1.5, A: 1.25, B: 1.0, C: 0.8 };
const STAT_FOR = { shooting: "tech.shoot", passing: "tech.pass", dribble: "tech.dribble", weight: "phys.strength", defend: "tech.defense", sprint: "phys.speed" };
const INFO = {
  shooting: { title: "슈팅 훈련", tag: "SHOOTING DRILL", how: "움직이는 조준점을 보고 <b>골키퍼 반대쪽 구석</b>에서 누르세요. 다섯 번 찹니다.", btn: "슈팅" },
  passing:  { title: "패스 훈련", tag: "PASSING DRILL", how: "동료 등번호를 <b>1부터 5까지 순서대로</b> 빠르게 누르세요. 흰 유니폼은 상대입니다.", btn: null },
  dribble:  { title: "드리블 훈련", tag: "DRIBBLE DRILL", how: "◀ ▶ 버튼이나 화면을 밀어 <b>마네킹과 콘을 피하세요</b>. 12초 버티면 끝납니다.", btn: null },
  weight:   { title: "웨이트 트레이닝", tag: "STRENGTH", how: "줄어드는 원이 <b>주황 테두리에 닿을 때</b> 누르세요. 다섯 번 듭니다.", btn: "들어 올리기" },
  defend:   { title: "수비 훈련", tag: "1 ON 1 DEFENDING", how: "<b>어깨가 기우는 쪽(주황 화살표)</b>으로 옮겨 서고, 초록 띠 안에서 태클하세요. 다섯 번 막습니다.", btn: null },
  sprint:   { title: "스프린트 훈련", tag: "40M SPRINT", how: "호루라기(삑!)가 울리면 누른 채 출발. 힘 게이지를 <b>초록 칸</b>에 맞추고, 빨간 칸은 피하세요.", btn: null },
};
const ease = v => Math.max(0, Math.min(1, (v - 20) / 60));
export function statFor(kind) { return STAT_FOR[kind]; }

// 난이도 단계: 그 훈련의 능력치 45 / 60 / 75 에서 한 단계씩
export const levelOf = v => v >= 75 ? 4 : v >= 60 ? 3 : v >= 45 ? 2 : 1;
const LV_NAME = ["", "기본", "중급", "상급", "프로"];
const LV_NOTE = {
  shooting: ["", "", "조준점이 더 빨라졌습니다.", "골키퍼가 좌우로 움직입니다.", "골키퍼가 조준점을 따라붙습니다."],
  passing:  ["", "", "상대가 한 명 늘고 시간이 줄었습니다.", "상대 선수들이 패스 길로 움직입니다.", "상대가 더 많고, 시간이 더 짧습니다."],
  dribble:  ["", "", "더 빠르게 몰고 갑니다.", "마네킹 두 개가 나란히 막아섭니다.", "더 빠르고, 두 개가 더 자주 막습니다."],
  weight:   ["", "", "원이 더 빨리 줄어듭니다.", "원이 줄어드는 속도가 매번 바뀝니다.", "판정 범위가 좁아졌습니다."],
  defend:   ["", "", "동료가 더 빨리 들어옵니다.", "한 번 속이고 들어오는 동료가 있습니다.", "더 빠르고, 태클 범위가 좁습니다."],
  sprint:   ["", "", "게이지가 조금 더 빨리 움직입니다.", "초록 칸이 좁아졌습니다.", "초록 칸이 더 좁고, 게이지가 빠릅니다."],
};

// 공통 그래픽 조각
const SHIRT = (fill, stroke, num, numFill = "#fff") => `<path d="M-5 -4 L-2 -6 Q0 -4.6 2 -6 L5 -4 L6.5 -0.5 L4 0.6 L4 6 L-4 6 L-4 0.6 L-6.5 -0.5 Z" fill="${fill}" stroke="${stroke}" stroke-width=".6" stroke-linejoin="round"/>
  <path d="M2.9 .2 L4 .6 L4 6 L2.7 6 Z M-6.5 -.5 L-4 .6 L-4.2 -1.2 Z" fill="rgba(0,0,20,.14)"/>
  <path d="M-6.1 -1.3 L-4.1 -.3 M6.1 -1.3 L4.1 -.3" stroke="rgba(0,0,30,.28)" stroke-width=".45"/>
  <path d="M-3.2 -3.6 Q-2.6 0 -3 4.6" stroke="rgba(255,255,255,.18)" stroke-width=".7" fill="none" stroke-linecap="round"/>
  ${/ShirtO/.test(fill) ? `<path d="M-2 -6 Q0 -4.4 2 -6" fill="none" stroke="#1F2C8F" stroke-width=".8"/>` : /ShirtW/.test(fill) ? `<path d="M-2 -6 Q0 -4.4 2 -6" fill="none" stroke="#2D3FD1" stroke-width=".8"/>` : ""}
  ${num != null ? `<text y="3.2" text-anchor="middle" class="mg-num" fill="${numFill}">${num}</text>` : ""}`;
// 사람 머리 (r=1 기준, translate·scale로 크기 맞춤). v: 머리 모양 0 짧게 깎음 1 삐죽 2 가르마 3 아주 짧게
const HAIR = [
  "M-1.02 -.05 Q-1.12 -1.1 -.3 -1.22 Q.6 -1.32 1.02 -.75 Q1.12 -.4 1.02 -.05 L.92 -.38 Q.7 -.72 .2 -.68 Q-.5 -.76 -.9 -.38 Z",
  "M-1.02 -.05 Q-1.12 -1.05 -.3 -1.16 Q.6 -1.25 1.02 -.7 Q1.12 -.4 1.02 -.05 L.92 -.4 Q.7 -.74 .2 -.7 Q-.5 -.78 -.9 -.4 Z M-.85 -.9 L-.62 -1.38 L-.38 -1.06 L-.1 -1.46 L.15 -1.1 L.44 -1.4 L.6 -1.04 L.88 -1.2 L.92 -.78 Z",
  "M-1.02 -.05 Q-1.15 -1.15 -.1 -1.2 Q.95 -1.25 1.04 -.3 L.98 -.1 Q.75 -.55 .3 -.62 Q-.2 -.5 -.55 -.74 Q-.85 -.5 -.95 -.1 Z",
  "M-.98 -.2 Q-1.02 -1.08 0 -1.1 Q1.02 -1.08 .98 -.2 Q.8 -.66 0 -.68 Q-.8 -.66 -.98 -.2 Z",
];
const headFront = (cy, r, v = 0, hc = "#17171C") => `<g transform="translate(0,${cy}) scale(${r})">
    <ellipse cx="-.98" cy=".1" rx=".17" ry=".27" fill="#D99E76"/><ellipse cx=".98" cy=".1" rx=".17" ry=".27" fill="#D99E76"/>
    <path d="M-.95 -.15 Q-1 .55 -.45 .88 Q0 1.05 .45 .88 Q1 .55 .95 -.15 Q.92 -.98 0 -1 Q-.92 -.98 -.95 -.15 Z" fill="url(#mgSkin)"/>
    <path d="${HAIR[v % 4]}" fill="${hc}" opacity="${v % 4 === 3 ? .82 : 1}"/>
    <path d="M-.55 -.92 Q0 -1.12 .5 -.95" stroke="rgba(255,255,255,.2)" stroke-width=".1" fill="none"/>
    <path d="M-.62 -.3 L-.2 -.25 M.2 -.25 L.62 -.3" stroke="#22160F" stroke-width=".13" stroke-linecap="round"/>
    <circle cx="-.38" cy="0" r=".11" fill="#1D1712"/><circle cx=".38" cy="0" r=".11" fill="#1D1712"/>
    <path d="M.03 .12 Q.15 .36 -.04 .4" stroke="rgba(150,80,50,.55)" stroke-width=".08" fill="none" stroke-linecap="round"/>
    <path d="M-.22 .62 Q0 .72 .22 .62" stroke="#8A4A38" stroke-width=".1" fill="none" stroke-linecap="round"/>
  </g>`;
const headBack = (cy, r, hc = "#17171C") => `<g transform="translate(0,${cy}) scale(${r})">
    <ellipse cx="-.98" cy=".12" rx=".18" ry=".3" fill="#D99E76"/><ellipse cx=".98" cy=".12" rx=".18" ry=".3" fill="#D99E76"/>
    <circle r="1" fill="url(#mgSkin)"/>
    <path d="M-1.02 .3 Q-1.12 -1.12 0 -1.18 Q1.12 -1.12 1.02 .3 Q.55 .6 0 .52 Q-.55 .6 -1.02 .3 Z" fill="${hc}"/>
    <path d="M-.5 -.8 Q0 -1.02 .48 -.82" stroke="rgba(255,255,255,.18)" stroke-width=".1" fill="none"/>
  </g>`;
// 입체감 있는 공: 가운데 오각형 + 가장자리 조각 + 둥근 음영 + 하이라이트 (그라데이션은 COMMON_DEFS)
const BALL = r => {
  const pent = (cx, cy, k) => Array.from({ length: 5 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; return `${(cx + Math.cos(a) * r * k).toFixed(2)},${(cy + Math.sin(a) * r * k).toFixed(2)}`; }).join(" ");
  const edge = [0, 1, 2, 3, 4].map(i => { const a = -Math.PI / 2 + (i + 0.5) * Math.PI * 2 / 5; return `<polygon points="${pent(Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98, 0.32)}" fill="#1B1E26"/>`; }).join("");
  return `<g class="mg-ball"><circle r="${r}" fill="#F7F8FB"/><g clip-path="circle(${r}px at 0 0)">${edge}</g><polygon points="${pent(0, 0, 0.4)}" fill="#1B1E26"/>
    <circle r="${r}" fill="url(#mgBallShade)"/><circle r="${r}" fill="none" stroke="rgba(10,14,30,.55)" stroke-width="${(r * 0.08).toFixed(2)}"/>
    <ellipse cx="${(-r * 0.36).toFixed(2)}" cy="${(-r * 0.42).toFixed(2)}" rx="${(r * 0.3).toFixed(2)}" ry="${(r * 0.18).toFixed(2)}" fill="rgba(255,255,255,.8)" transform="rotate(-30 ${(-r * 0.36).toFixed(2)} ${(-r * 0.42).toFixed(2)})"/></g>`;
};
// 모든 장면이 같이 쓰는 그라데이션 (공 음영, 피부, 유니폼 주름)
const COMMON_DEFS = `
  <radialGradient id="mgBallShade" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="rgba(255,255,255,0)"/><stop offset=".55" stop-color="rgba(20,30,60,.06)"/><stop offset="1" stop-color="rgba(10,16,40,.55)"/></radialGradient>
  <linearGradient id="mgSkin" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#D99E76"/><stop offset=".45" stop-color="#F2C49B"/><stop offset="1" stop-color="#C98C66"/></linearGradient>
  <linearGradient id="mgShirtO" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#D9520F"/><stop offset=".4" stop-color="#FF7A2A"/><stop offset=".7" stop-color="#FF6B1A"/><stop offset="1" stop-color="#C94A0C"/></linearGradient>
  <linearGradient id="mgShirtW" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#C7CDE0"/><stop offset=".4" stop-color="#FFFFFF"/><stop offset=".75" stop-color="#EEF1FA"/><stop offset="1" stop-color="#B9C0D6"/></linearGradient>
  <linearGradient id="mgNavy" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#141E66"/><stop offset=".5" stop-color="#2A3AA8"/><stop offset="1" stop-color="#121A5A"/></linearGradient>
  <linearGradient id="mgBlue" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1F2EA8"/><stop offset=".5" stop-color="#3B50E6"/><stop offset="1" stop-color="#1C2A99"/></linearGradient>`;
// 관중석: 점 대신 머리·어깨 실루엣, 드문드문 켜지는 카메라 플래시
function crowdRows(rowsY, cols, dx, seed = 1) {
  const pal = ["#232C63", "#2E3874", "#3A4583", "#C9561A", "#D9DDF0", "#1B2358", "#B8862F"];
  let out = "", fl = "";
  rowsY.forEach((y, row) => {
    for (let i = 0; i < cols; i++) {
      const x = i * dx + (row % 2) * dx / 2 + 1, k = (i * 7 + row * 3 + seed) % 7, c = pal[k];
      const op = (0.45 + ((i * 13 + row * 5) % 6) * 0.09).toFixed(2), sz = 1 + ((i * 3 + row) % 3) * 0.08;
      out += `<g transform="translate(${x.toFixed(1)},${y}) scale(${sz.toFixed(2)})" opacity="${op}"><path d="M-1.7 3.4 Q-1.7 1.3 0 1.2 Q1.7 1.3 1.7 3.4 Z" fill="${c}"/><circle cy="0" r="1.05" fill="${k === 4 ? "#8E94B0" : "#C49A7A"}" opacity=".85"/></g>`;
      if ((i * 31 + row * 17 + seed) % 23 === 0) fl += `<circle class="mg-bulb" cx="${x.toFixed(1)}" cy="${y}" r="1.1" style="animation-delay:${(((i * 37 + row * 11) % 50) / 10).toFixed(1)}s"/>`;
    }
  });
  return out + `<g fill="#fff">${fl}</g>`;
}
// 조명탑: 램프 여러 개 + 번짐 + 가로 빛줄기
const floodBank = (cx, cy, w = 12) => `<g transform="translate(${cx},${cy})">
    <rect x="${-w / 2 - 0.8}" y="-2.6" width="${w + 1.6}" height="5.2" rx=".8" fill="#141A36" stroke="#3A4466" stroke-width=".3"/>
    ${Array.from({ length: 8 }, (_, i) => `<rect x="${(-w / 2 + (i % 4) * w / 4 + 0.35).toFixed(2)}" y="${i < 4 ? -2 : 0.2}" width="${(w / 4 - 0.7).toFixed(2)}" height="1.8" rx=".3" fill="#FFFDF4"/>`).join("")}
    <ellipse rx="${w * 1.9}" ry="${w * 1.2}" fill="url(#mgBloom)" opacity=".9"/>
    <rect x="${-w * 2.6}" y="-.3" width="${w * 5.2}" height=".6" fill="url(#mgFlare)"/>
    <rect x="-.3" y="${-w * 1.1}" width=".6" height="${w * 2.2}" fill="url(#mgFlare)" opacity=".5" transform="rotate(90) rotate(-90)"/>
  </g>`;
const STADIUM_DEFS = `
  <radialGradient id="mgBloom" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="rgba(255,246,218,.9)"/><stop offset=".28" stop-color="rgba(255,236,190,.35)"/><stop offset="1" stop-color="rgba(255,236,190,0)"/></radialGradient>
  <linearGradient id="mgFlare" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="rgba(255,240,210,0)"/><stop offset=".5" stop-color="rgba(255,245,225,.95)"/><stop offset="1" stop-color="rgba(255,240,210,0)"/></linearGradient>
  <linearGradient id="mgHaze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(120,140,220,0)"/><stop offset="1" stop-color="rgba(150,170,240,.22)"/></linearGradient>
  <linearGradient id="mgBoard" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2A3BB8"/><stop offset="1" stop-color="#16206E"/></linearGradient>`;
// 광고판: LED 느낌 + 글씨
const boards = (y, h, x0 = 0, x1 = 160) => {
  const words = ["GOHEUNG FC", "DREAM", "고흥대서중", "U-15"];
  let s = `<rect x="${x0}" y="${y}" width="${x1 - x0}" height="${h}" fill="#070B22"/>`;
  for (let x = x0, i = 0; x < x1; x += 22, i++) s += `<rect x="${x + 0.6}" y="${y + 0.6}" width="20.8" height="${h - 1.2}" rx=".5" fill="${i % 2 ? "url(#mgBoard)" : "#0F1640"}"/>
    <text x="${x + 11}" y="${y + h / 2 + 0.95}" text-anchor="middle" class="mg-boardtxt" fill="${i % 2 ? "#FFFFFF" : "#FF8A3D"}">${words[i % 4]}</text>`;
  return s + `<rect x="${x0}" y="${y}" width="${x1 - x0}" height=".35" fill="rgba(255,255,255,.25)"/>`;
};
// 터지는 조각 (골·완벽 등)
function burst(parent, x, y, { n = 14, colors = ["#FF6B1A", "#FFC93C", "#FFFFFF", "#3B50E6"], spread = 16, size = 1.1, cls = "mg-spark" } = {}) {
  parent.insertAdjacentHTML("beforeend", `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)})">${Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.5, d = spread * (0.55 + Math.random() * 0.6);
    return `<rect class="${cls}" x="${-size / 2}" y="${-size / 4}" width="${size}" height="${size / 2}" fill="${colors[i % colors.length]}" style="--dx:${(Math.cos(a) * d).toFixed(1)}px;--dy:${(Math.sin(a) * d - spread * 0.3).toFixed(1)}px;--r:${Math.round(Math.random() * 720 - 360)}deg"/>`;
  }).join("")}</g>`);
  const g = parent.lastElementChild; setTimeout(() => g.remove(), 900);
}
// 필름 질감 (한 번만 만들어 CSS 변수로)
function ensureGrain() {
  if (document.documentElement.style.getPropertyValue("--mg-grain")) return;
  try {
    const c = document.createElement("canvas"); c.width = c.height = 96;
    const x = c.getContext("2d"), d = x.createImageData(96, 96);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    x.putImageData(d, 0, 0);
    document.documentElement.style.setProperty("--mg-grain", `url(${c.toDataURL()})`);
  } catch { /* 캔버스가 없으면 질감 없이 */ }
}

export function playMinigame(kind, statValue, slotLabel) {
  return new Promise(resolve => {
    const info = INFO[kind];
    const lv = levelOf(statValue);
    TOD = todOf(slotLabel);
    // 세로로 긴 휴대폰 화면: 창을 화면 가득 띄우고 장면도 세로형으로 그림
    const tall = innerHeight / innerWidth > 1.3 && innerWidth < 700;
    let finished = false, stop = () => {};
    const html = `<div class="mg k-${kind}">
      <div class="mg-head"><span class="eyebrow">${info.tag}</span><h2>${info.title}</h2><span class="mg-lv lv${lv}">LV.${lv} ${LV_NAME[lv]}</span><span class="mute">${slotLabel}</span></div>
      <p class="sub">${info.how}${LV_NOTE[kind][lv] ? ` <b class="mg-lvnote">${LV_NOTE[kind][lv]}</b>` : ""}</p>
      <div class="mg-area k-${kind}" id="mga"></div>
      <div class="mg-status" id="mgs" aria-live="polite"></div>
      <div class="ctl-row" id="mgc"><button class="btn btn-ghost" data-skip>건너뛰기 (B등급)</button><button class="btn btn-kit" data-go>시작</button></div>
    </div>`;
    ensureGrain();
    openModal(html, (el, close) => {
      const area = el.querySelector("#mga"), status = el.querySelector("#mgs"), ctl = el.querySelector("#mgc");
      const mg = el.querySelector(".mg");
      // 남은 높이에 맞춰 장면 크기를 정함 (가로·세로 비율은 그대로)
      const fit = () => {
        if (!tall || !area.isConnected) return;
        const svg = area.querySelector("svg"); if (!svg) return;
        const vb = svg.viewBox.baseVal, ar = vb.width / vb.height;
        // 장면을 뺀 나머지(제목·설명·상태·버튼) 높이를 직접 더해서 남는 높이를 구함
        const others = [...mg.children].filter(c => c !== area).reduce((t, c) => {
          const cs = getComputedStyle(c); return t + c.offsetHeight + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom);
        }, 0);
        const availH = mg.clientHeight - others - 14;
        const availW = mg.clientWidth;
        const h = Math.max(160, Math.min(availH, availW / ar));
        area.style.width = `${Math.floor(h * ar)}px`;
      };
      addEventListener("resize", fit);
      const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => fit()) : null;
      ro?.observe(ctl);
      PREVIEW[kind](area, tall);
      requestAnimationFrame(fit);
      const prevStop = () => { removeEventListener("resize", fit); ro?.disconnect(); };
      const done = grade => {
        if (finished) return; finished = true; stop();
        const mult = GRADES[grade];
        area.insertAdjacentHTML("beforeend", `<div class="mg-result"><span class="mg-bigrade m${grade}">${grade}</span><span>훈련 효과 ×${mult}</span></div>`);
        status.textContent = "";
        ctl.innerHTML = `<button class="btn btn-kit btn-wide" data-ok>확인</button>`;
        fit(); prevStop();                                   // 확인 버튼이 생긴 만큼 장면 크기를 다시 맞춤
        ctl.querySelector("[data-ok]").addEventListener("click", () => { close(); resolve({ grade, mult }); });
        ctl.querySelector("[data-ok]").focus({ preventScroll: true });
      };
      ctl.querySelector("[data-skip]").addEventListener("click", () => { finished = true; stop(); prevStop(); close(); resolve({ grade: "B", mult: 1, skipped: true }); });
      ctl.querySelector("[data-go]").addEventListener("click", () => {
        ctl.innerHTML = info.btn ? `<button class="btn btn-kit btn-wide mg-act" data-act>${info.btn}</button>` : "";
        stop = GAMES[kind](area, status, ctl, ease(statValue), done, lv, tall) || (() => {});
        requestAnimationFrame(fit);
      });
    }, { dismissable: false, cls: tall ? "mg-modal mg-tall" : "mg-modal" });
  });
}

// 시작 전 미리보기 화면
const PREVIEW = {
  shooting: (area, tall) => { area.innerHTML = shootScene(tall); },
  passing: (area, tall) => {
    const demo = [{ x: 40, y: 30 }, { x: 74, y: 22 }, { x: 116, y: 34 }, { x: 54, y: 66 }, { x: 96, y: 70 }, { x: 132, y: 62 }, { x: 80, y: 74 }];
    area.innerHTML = passScene(demo, 5, tall).replace(/<\/svg>/, `<text x="${tall ? 48 : 80}" y="${tall ? 84 : 54}" class="mg-cap mgp-cap">준비되면 시작</text></svg>`);
  },
  dribble: (area, tall) => { if (dr3dOn()) return dribble3dPreview(area, tall, () => PREVIEW.dribble(area, tall)); area.innerHTML = `<div class="mgd-wrap">${dribbleScene(tall)}</div>`; },
  weight: (area, tall) => { area.innerHTML = weightScene(tall); wtDraw(area.querySelector("svg"), 1); },
  defend: (area, tall) => { area.innerHTML = `<div class="mgd-wrap">${defendScene(tall)}</div>`; },
  sprint: (area, tall) => {
    if (dr3dOn()) return sprint3dPreview(area, tall, () => PREVIEW.sprint(area, tall));
    area.innerHTML = sprintScene(tall);
    const cam = tall ? 22 : 8;                                      // 경기 시작 때와 같은 카메라 위치: 출발선과 세 명이 보이게
    area.querySelector("#spWorld").setAttribute("transform", `translate(${cam},0)`);
    [["#spR1", 0], ["#spMe", 1], ["#spR2", 2]].forEach(([q, i]) => area.querySelector(q).setAttribute("transform", `translate(${(cam / SP_LANES[i].k).toFixed(2)},0)`));
    area.querySelectorAll("#spMeb, #spR1b, #spR2b").forEach((g, i) => spDraw(g, 0.6 + i));
  },
};

// ── 슈팅 ────────────────────────────
// 방과 후 학교 운동장, 원근감 있는 골문(뒤 기둥·옆 그물), 우리 팀 골키퍼. 좌표: 가로 160 × 세로 96
// 시간대 빛(오전·오후·저녁)은 드리블·수비·스프린트와 같음 (schoolBackdrop)
const GX0 = 30, GX1 = 130, GTOP = 20, GLINE = 62;   // 골대 안쪽 왼쪽·오른쪽, 크로스바, 골라인
// 골키퍼: 무릎을 굽히고 두 손을 앞으로 내민 준비 자세. 팔은 어깨를 축으로 돌려 다이빙 때 위로 뻗음
function keeperSVG() {
  const HL = [-2.7, -14], HR = [2.7, -14], KL = [-6.4, -8.4], KR = [6.4, -8.4], AL = [-6.8, -1.8], AR = [6.8, -1.8];
  const SL = [-4.6, -23.2], SR = [4.6, -23.2], EL = [-8.4, -18.6], ER = [8.4, -18.6], WL = [-8.2, -14.8], WR = [8.2, -14.8];
  const at = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  // 팔: 소매(어깨 쪽 진한 판) → 팔뚝 → 손목 밴드 → 큰 장갑(손가락 마디·엄지·주황 띠)
  const arm = (S, E, W, side) => {
    const s = side === "L" ? -1 : 1;
    return `<g class="gk-arm" data-side="${side}">
      <path d="${limb(S, E, 3.1, 2.6, .5)}" fill="url(#gkKit)" stroke="#0B5F68" stroke-width=".28"/>
      <path d="${limb(S, at(S, E, .45), 3.2, 2.9, .2)}" fill="#0F7D89" opacity=".55"/>
      <path d="${limb(E, W, 2.6, 2.2, .3)}" fill="url(#gkKit)" stroke="#0B5F68" stroke-width=".28"/>
      <path d="${limb(at(E, W, .72), W, 2.5, 2.3, 0)}" fill="#0B4F57"/>
      <g transform="translate(${W[0]},${W[1] + 0.5})">
        <rect x="-2.1" y="-1" width="4.2" height="1.7" rx=".5" fill="#FF6B1A" stroke="#B9470B" stroke-width=".2"/>
        <rect x="-2.1" y="-.3" width="4.2" height=".35" fill="#FFC93C"/>
        <path d="M-2.5 .6 Q-2.8 2.7 -2 4.1 Q-1.5 4.9 -.9 4.4 Q-.5 5 0 4.5 Q.5 5 .9 4.4 Q1.5 4.9 2 4.1 Q2.8 2.7 2.5 .6 Z" fill="#F7F8FB" stroke="#AEB6C8" stroke-width=".25"/>
        <path d="M${s * 2.4} 1 Q${s * 3.6} 1.6 ${s * 3.1} 3 Q${s * 2.6} 3.4 ${s * 2.2} 2.6" fill="#EEF1F8" stroke="#AEB6C8" stroke-width=".22"/>
        <path d="M-1.2 2 V4 M0 1.9 V4.2 M1.2 2 V4" stroke="#C9CFDC" stroke-width=".22" stroke-linecap="round"/>
        <rect x="-1.7" y="1" width="3.4" height=".55" rx=".25" fill="#FF6B1A" opacity=".85"/>
      </g></g>`;
  };
  // 다리: 반바지 아래 남색 타이츠 → 무릎 → 청록 양말(흰 띠·테이프) → 징 박힌 검은 축구화(흰 줄)
  const leg = (H, K, A, s) => `
    <path d="${limb(H, K, 3.8, 3.1, .6)}" fill="#18213F"/>
    <path d="M${(H[0] + s * 1.1).toFixed(2)} ${H[1] + 1} L${(K[0] + s * .6).toFixed(2)} ${K[1] - .6}" stroke="rgba(120,140,220,.28)" stroke-width=".45" stroke-linecap="round"/>
    <ellipse cx="${K[0]}" cy="${K[1]}" rx="1.7" ry="1.35" fill="#0F1630"/>
    <path d="${limb(K, A, 2.7, 2.1, .45)}" fill="#1BA6B5" stroke="#0E7F8A" stroke-width=".25"/>
    <path d="${limb(at(K, A, .12), at(K, A, .3), 2.9, 2.7, 0)}" fill="#F4F6FB"/>
    <path d="${limb(at(K, A, .58), at(K, A, .7), 2.5, 2.4, 0)}" fill="#E9EDF5" opacity=".9"/>
    <path d="M${(A[0] - s * 2.1).toFixed(2)} -2.4 Q${(A[0] - s * 2.4).toFixed(2)} .4 ${(A[0] + s * .4).toFixed(2)} .5 H${(A[0] + s * 2.2).toFixed(2)} Q${(A[0] + s * 2.4).toFixed(2)} -1 ${(A[0] + s * 1.6).toFixed(2)} -2.4 Z" fill="#0D0F14"/>
    <path d="M${(A[0] - s * 1.6).toFixed(2)} -1.2 L${(A[0] + s * 1.6).toFixed(2)} -.4" stroke="#F4F6FB" stroke-width=".38" stroke-linecap="round"/>
    <path d="M${(A[0] - s * 1.9).toFixed(2)} .55 H${(A[0] + s * 2.1).toFixed(2)}" stroke="#3A4155" stroke-width=".3"/>
    ${[-1.2, 0, 1.2].map(o => `<rect x="${(A[0] + s * o - .25).toFixed(2)}" y=".55" width=".5" height=".45" rx=".1" fill="#8E97AA"/>`).join("")}`;
  return `<ellipse cx="0" cy=".7" rx="11.5" ry="1.9" fill="${pal().shadow}"/>
    <ellipse cx="0" cy=".7" rx="6" ry="1.1" fill="${pal().shadow}"/>
    ${leg(HL, KL, AL, -1)}${leg(HR, KR, AR, 1)}
    <path d="M-5 -15.8 H5 L5.7 -11.5 Q3 -10.5 0 -12.5 Q-3 -10.5 -5.7 -11.5 Z" fill="#141B36"/>
    <path d="M-5.2 -15.4 L-5.5 -11.9 M5.2 -15.4 L5.5 -11.9" stroke="#F4F6FB" stroke-width=".42"/>
    <path d="M-.2 -15.6 L0 -12.6" stroke="rgba(0,0,0,.35)" stroke-width=".3"/>
    <path d="${limb([0, -24.6], [0, -14.4], 10.2, 8.6, .8)}" fill="url(#gkKit)" stroke="#0B5F68" stroke-width=".35"/>
    <path d="M-4.9 -23.4 Q-3.7 -19 -4.3 -14.8 M4.9 -23.4 Q3.7 -19 4.3 -14.8" fill="none" stroke="rgba(0,55,64,.32)" stroke-width=".7"/>
    <path d="M-3.6 -22.4 L3.6 -18.4 M-3.8 -19.6 L1.4 -16.8" stroke="rgba(255,255,255,.1)" stroke-width="1.1"/>
    <path d="M-2.3 -24.8 L0 -22.3 L2.3 -24.8" fill="none" stroke="#0B4F57" stroke-width=".8" stroke-linejoin="round"/>
    <path d="M-2.3 -24.8 L0 -22.3 L2.3 -24.8" fill="none" stroke="#FF6B1A" stroke-width=".25" stroke-linejoin="round"/>
    <circle cx="-2.5" cy="-20.9" r=".95" fill="#FF6B1A" stroke="#F4F6FB" stroke-width=".22"/>
    <text x="1.2" y="-15.9" text-anchor="middle" font-size="5.4" font-weight="800" fill="#0B3F47" font-family="Barlow Condensed, sans-serif">1</text>
    <path d="M-4.4 -15.2 H4.4" stroke="#0B4F57" stroke-width=".7"/>
    ${arm(SL, EL, WL, "L")}${arm(SR, ER, WR, "R")}
    <path d="M-1.4 -26.8 H1.4 V-24.4 Q0 -23.6 -1.4 -24.4 Z" fill="#C98C66"/>
    <path d="M-1.4 -25.2 Q0 -24.4 1.4 -25.2" stroke="rgba(90,40,20,.3)" stroke-width=".4" fill="none"/>
    <ellipse cx="-3.6" cy="-29.1" rx=".6" ry=".9" fill="#D99E76"/><ellipse cx="3.6" cy="-29.1" rx=".6" ry=".9" fill="#D99E76"/>
    <path d="M-3.5 -30.4 Q-3.7 -27.1 -1.7 -25.9 Q0 -25.2 1.7 -25.9 Q3.7 -27.1 3.5 -30.4 Q3.4 -33.5 0 -33.6 Q-3.4 -33.5 -3.5 -30.4 Z" fill="url(#mgSkin)"/>
    <path d="M2.2 -26.4 Q3.4 -27.4 3.4 -29.6" stroke="rgba(150,80,50,.25)" stroke-width=".6" fill="none"/>
    <path d="M-3.8 -29.5 Q-4.3 -33.6 -1.3 -34.5 Q1.9 -35.2 3.7 -33.3 Q4.5 -31.6 3.8 -29.5 L3.3 -30.7 Q3 -32.1 1.6 -32.3 L.5 -31.6 L-.5 -32.3 Q-2.6 -32.4 -3.2 -30.7 Z" fill="#17171C"/>
    <path d="M-2.6 -34 L-2.1 -35.2 L-1.3 -34.4 L-.6 -35.5 L.2 -34.6 L1.1 -35.5 L1.6 -34.5 L2.6 -35 L2.6 -34" fill="#17171C"/>
    <path d="M-2.4 -33.6 Q0 -34.6 2.3 -33.5" stroke="rgba(255,255,255,.16)" stroke-width=".35" fill="none"/>
    <path d="M-2.5 -30.7 L-.8 -30.4 M.8 -30.4 L2.5 -30.7" stroke="#22160F" stroke-width=".5" stroke-linecap="round"/>
    <ellipse cx="-1.5" cy="-29.3" rx=".62" ry=".44" fill="#FBFBF7"/><ellipse cx="1.5" cy="-29.3" rx=".62" ry=".44" fill="#FBFBF7"/>
    <circle cx="-1.4" cy="-29.25" r=".32" fill="#1D1712"/><circle cx="1.4" cy="-29.25" r=".32" fill="#1D1712"/>
    <path d="M0 -29 Q.5 -27.9 -.15 -27.7" stroke="rgba(150,80,50,.6)" stroke-width=".3" fill="none" stroke-linecap="round"/>
    <path d="M-.85 -26.75 Q0 -26.35 .85 -26.75" stroke="#8A4A38" stroke-width=".38" fill="none" stroke-linecap="round"/>`;
}
// tall: 세로 휴대폰에서는 좌우를 조금 잘라 내고 위(하늘·학교)와 아래(잔디·내 다리)를 늘려 크게 보여 줌
function shootScene(tall = false) {
  const P = pal(), Y0 = tall ? -40 : 0, H = tall ? 160 : 96, YB = tall ? 120 : 96, night = TOD === "night";
  const g2 = P.grass;
  const stripes = [[40, 45], [45, 51], [51, 58], [58, 66], [66, 76], [76, 88], [88, 96], ...(tall ? [[96, 106], [106, 120]] : [])]
    .map(([y0, y1], i) => `<rect x="0" y="${y0}" width="160" height="${y1 - y0}" fill="${i % 2 ? g2[1] : g2[0]}"/>`).join("");
  const VP = [80, -30];
  const fan = Array.from({ length: 14 }, (_, i) => {
    const a = -150 + i * 32, b = a + 16, y = YB, t = (40 - VP[1]) / (y - VP[1]);
    return `<polygon points="${(VP[0] + (a - VP[0]) * t).toFixed(1)},40 ${(VP[0] + (b - VP[0]) * t).toFixed(1)},40 ${b.toFixed(1)},${y} ${a.toFixed(1)},${y}" fill="rgba(0,0,0,.05)"/>`;
  }).join("");
  // 골대 깊이: 뒤쪽 아래 모서리(바닥)와 뒤 기둥 위 끝
  const BX0 = GX0 + 7, BX1 = GX1 - 7, BY = GLINE - 7, BT = GTOP + 10;
  const netA = night ? .3 : .5, depth = night ? "rgba(4,8,24,.5)" : "rgba(255,255,255,.06)";
  return `<svg viewBox="${tall ? "20 -40 120 160" : "0 0 160 96"}" class="mg-svg mg-shoot sch-${TOD}">
    <defs>${COMMON_DEFS}${STADIUM_DEFS}${SCHOOL_DEFS()}
      <linearGradient id="shPost" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9AA4B8"/><stop offset=".35" stop-color="#FFFFFF"/><stop offset=".6" stop-color="#E6EAF2"/><stop offset="1" stop-color="#8994AA"/></linearGradient>
      <linearGradient id="shBar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".6" stop-color="#DCE1EB"/><stop offset="1" stop-color="#8994AA"/></linearGradient>
      <pattern id="shNet" width="2.4" height="2.4" patternUnits="userSpaceOnUse"><path d="M0 0 L2.4 2.4 M2.4 0 L0 2.4" stroke="rgba(255,255,255,${netA})" stroke-width=".2"/></pattern>
      <linearGradient id="shNetDepth" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${depth}"/><stop offset="1" stop-color="rgba(0,0,0,.08)"/></linearGradient>
      <radialGradient id="shVig" cx=".5" cy=".5" r=".72"><stop offset=".55" stop-color="rgba(0,0,0,0)"/><stop offset="1" stop-color="rgba(0,0,0,${P.vig + .1})"/></radialGradient>
      <linearGradient id="gkKit" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#138C99"/><stop offset=".4" stop-color="#2CD3E3"/><stop offset=".7" stop-color="#1FC0D0"/><stop offset="1" stop-color="#0F7D89"/></linearGradient>
      <pattern id="shBlade" width="3.2" height="2.2" patternUnits="userSpaceOnUse"><path d="M.5 2 L.7 1.1 M1.9 2.1 L2.2 1.3 M2.8 1.2 L3 .4 M1.2 1 L1.3 .3" stroke="rgba(255,255,255,.07)" stroke-width=".18" stroke-linecap="round"/><path d="M.2 1 L.35 .3 M2.4 2.1 L2.5 1.5" stroke="rgba(0,30,0,.1)" stroke-width=".18" stroke-linecap="round"/></pattern>
      <linearGradient id="shNear" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(0,0,0,0)"/><stop offset="1" stop-color="rgba(0,10,0,.28)"/></linearGradient>
    </defs>
    ${schoolBackdrop(0, 160, Y0, 40)}
    <!-- 잔디 -->
    ${stripes}${fan}<rect x="0" y="40" width="160" height="${YB - 40}" fill="url(#schTurf)"/>
    <rect x="0" y="40" width="160" height="6" fill="url(#schHaze)"/>
    <ellipse cx="80" cy="66" rx="70" ry="16" fill="url(#schPool)"/>
    <g fill="none" stroke="${P.line}" stroke-width=".55">
      <path d="M0 ${GLINE} H160"/>
      <path d="M20 ${GLINE} L12 72 H148 L140 ${GLINE}"/>
      <path d="M2 ${GLINE} L-14 92"/><path d="M158 ${GLINE} L174 92"/>
      <path d="M58 72 Q80 78 102 72" opacity=".7"/>
    </g>
    <rect x="0" y="40" width="160" height="${YB - 40}" fill="url(#shBlade)"/>
    <g fill="none" stroke="${P.line}" stroke-width=".8" opacity=".9"><path d="M-20 97 H180"/><path d="M63 97 Q80 104.5 97 97"/></g>
    <rect x="0" y="92" width="160" height="${YB - 92}" fill="url(#shNear)"/>
    <ellipse cx="80" cy="88.3" rx="2.2" ry=".75" fill="#fff" opacity=".8"/>
    <!-- 골대 그림자 -->
    <path d="M${GX0 + 1.2} ${GLINE} L${GX0 + 9} ${GLINE + 6} L${GX0 + 10.6} ${GLINE + 6} L${GX0 + 2.6} ${GLINE} Z M${GX1 - 1} ${GLINE} L${GX1 + 7} ${GLINE + 6} L${GX1 + 8.6} ${GLINE + 6} L${GX1 + 0.4} ${GLINE} Z" fill="${P.shadow}"/>
    <!-- 골문: 뒷그물, 옆그물, 지붕 그물, 뒤 기둥(받침대) -->
    <g id="shNetG">
      <path d="M${BX0} ${BT} H${BX1} V${BY} H${BX0} Z" fill="url(#shNetDepth)"/>
      <path d="M${BX0} ${BT} H${BX1} V${BY} H${BX0} Z" fill="url(#shNet)"/>
      <path d="M${GX0} ${GTOP} L${BX0} ${BT} V${BY} L${GX0} ${GLINE} Z" fill="url(#shNet)" opacity=".9"/>
      <path d="M${GX1} ${GTOP} L${BX1} ${BT} V${BY} L${GX1} ${GLINE} Z" fill="url(#shNet)" opacity=".9"/>
      <path d="M${GX0} ${GTOP} H${GX1} L${BX1} ${BT} H${BX0} Z" fill="url(#shNet)" opacity=".8"/>
      <path d="M${BX0} ${BY} H${BX1} L${GX1} ${GLINE} H${GX0} Z" fill="${P.shadow}" opacity=".6"/>
      <g fill="none" stroke="rgba(235,240,248,.85)" stroke-width=".5" stroke-linecap="round">
        <path d="M${GX0} ${GTOP} L${BX0} ${BT} V${BY} H${BX1} V${BT} L${GX1} ${GTOP}"/>
        <path d="M${BX0} ${BY} L${GX0} ${GLINE} M${BX1} ${BY} L${GX1} ${GLINE}" opacity=".7"/>
      </g>
      <path d="M${BX0} ${BT} H${BX1}" stroke="rgba(235,240,248,.5)" stroke-width=".35"/>
      <path d="M${BX0} ${BY - 1.2} Q80 ${BY + 1.4} ${BX1} ${BY - 1.2}" fill="none" stroke="rgba(235,240,248,.35)" stroke-width=".3"/>
      <path d="M${BX0} ${BT + 6} Q80 ${BT + 8.4} ${BX1} ${BT + 6}" fill="none" stroke="rgba(235,240,248,.18)" stroke-width=".3"/>
      <g fill="none" stroke="#7E889C" stroke-width=".7" stroke-linecap="round">
        <path d="M${GX0 + 1} ${GTOP + 1} L${BX0} ${BT} V${BY}"/><path d="M${GX1 - 1} ${GTOP + 1} L${BX1} ${BT} V${BY}"/>
      </g>
      <g fill="#E8ECF4">${Array.from({ length: 25 }, (_, i) => `<circle cx="${(GX0 + 2 + i * (GX1 - GX0 - 4) / 24).toFixed(1)}" cy="${GTOP + 1.7}" r=".28"/>`).join("")}</g>
    </g>
    <!-- 골대 (둥근 기둥 음영) -->
    <path d="M${GX0} ${GLINE + .6} V${GTOP} H${GX1} V${GLINE + .6}" fill="none" stroke="rgba(0,0,0,.3)" stroke-width="3.2" transform="translate(.8,.8)"/>
    <rect x="${GX0 - 1.3}" y="${GTOP - 1.3}" width="2.6" height="${GLINE - GTOP + 1.9}" fill="url(#shPost)"/>
    <rect x="${GX1 - 1.3}" y="${GTOP - 1.3}" width="2.6" height="${GLINE - GTOP + 1.9}" fill="url(#shPost)"/>
    <rect x="${GX0 - 1.3}" y="${GTOP - 1.3}" width="${GX1 - GX0 + 2.6}" height="2.6" fill="url(#shBar)"/>
    <!-- 골키퍼 -->
    <g transform="translate(0,${GLINE})"><g id="gk" class="mg-gkmove" style="transform:translateX(80px)"><g class="mg-keeper"><g class="mg-gkidle">${keeperSVG()}</g></g></g></g>
    <!-- 남은 공 자국 -->
    <g id="balls"></g>
    <g id="shTrailG"></g>
    <!-- 조준점 -->
    <g id="aim" transform="translate(80,40)">
      <circle r="7.4" fill="rgba(255,201,60,.1)"/>
      <circle r="4.8" fill="none" stroke="rgba(30,18,0,.45)" stroke-width="1.5"/>
      <circle r="4.8" fill="none" stroke="#FFD25A" stroke-width=".65"/>
      <g fill="none" stroke-linecap="round">
        <path d="M-7.6 0 H-5.6 M5.6 0 H7.6 M0 -7.6 V-5.6 M0 5.6 V7.6" stroke="rgba(30,18,0,.45)" stroke-width="1.5"/>
        <path d="M-7.6 0 H-5.6 M5.6 0 H7.6 M0 -7.6 V-5.6 M0 5.6 V7.6" stroke="#FFF1C2" stroke-width=".7"/>
      </g>
      <circle r="1.25" fill="rgba(30,18,0,.5)"/><circle r=".8" fill="#FFF6D8"/>
      <circle r="6.5" fill="none" stroke="rgba(255,210,90,.7)" stroke-width=".35" stroke-dasharray="1.6 1.8" class="mg-aimspin"/>
    </g>
    <!-- 공 -->
    <ellipse id="sshadow" cx="80" cy="88.2" rx="3.4" ry="1" fill="${P.shadow}"/>
    <g transform="translate(80,85.6)"><g id="sball">${BALL(2.9)}</g></g>
    <g id="shFx"></g>
    <text id="shMsg" x="80" y="52" text-anchor="middle" class="mg-shmsg"></text>
    <rect y="${Y0}" width="160" height="${H}" fill="url(#shVig)" pointer-events="none"/>
    <rect id="shFlash" y="${Y0}" width="160" height="${H}" fill="#FFF6D8" opacity="0" pointer-events="none"/>
  </svg>
  <div class="mg-hud"><span class="mg-dots" id="dots">${"<i></i>".repeat(5)}</span><span id="pts" class="num">0점</span></div>`;
}
function shooting(area, status, ctl, e, done, lv = 1, tall = false) {
  area.innerHTML = shootScene(tall);
  const aim = area.querySelector("#aim"), gk = area.querySelector("#gk"), keeper = gk.querySelector(".mg-keeper"), ball = area.querySelector("#sball"),
    shadow = area.querySelector("#sshadow"), net = area.querySelector("#shNetG"), msg = area.querySelector("#shMsg"),
    dots = area.querySelectorAll("#dots i"), pts = area.querySelector("#pts");
  const period = (1500 - e * 650) * [1, 1, 0.86, 0.76, 0.68][lv];   // 단계가 오를수록 조준점이 빨라짐
  const gkW = (26 - e * 8) * 1.32;                                    // 골키퍼가 막는 폭 (가로 160 기준)
  const MID = (GX0 + GX1) / 2, HALF = (GX1 - GX0) / 2 - 4;
  let shot = 0, score = 0, x = MID, y = 40, t0 = performance.now(), raf, anim, lock = false, gkC = MID, gkBase = MID, gkPh = Math.random() * 6;
  const setGk = (c, smooth) => { gkC = c; gk.style.transition = smooth ? "" : "none"; gk.style.transform = `translateX(${c}px)`; };
  const placeGk = () => { gkBase = MID - 28 + Math.random() * 56; setGk(gkBase, true); };
  gk.style.transform = `translateX(${MID}px)`;
  placeGk();
  const loop = now => {
    const t = (now - t0) / period;
    if (!lock) {                                  // 찬 뒤에는 조준점이 그 자리에 멈춤
      x = MID + Math.sin(t * Math.PI * 2) * HALF; y = (GTOP + GLINE) / 2 + 1 + Math.sin(t * Math.PI * 3.1) * 15;
      aim.setAttribute("transform", `translate(${x.toFixed(2)},${y.toFixed(2)})`);
    }
    if (!lock && lv >= 3) {
      let c = gkBase + Math.sin(now / (lv >= 4 ? 520 : 700) + gkPh) * (lv >= 4 ? 14 : 18);   // LV.3 좌우로 움직임
      if (lv >= 4) c += (x - c) * 0.22;                                                      // LV.4 조준점 쪽으로 따라붙음
      setGk(Math.max(GX0 + 8, Math.min(GX1 - 8, c)), false);
    }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  const fire = () => {
    if (lock) return; lock = true;
    const saved = Math.abs(x - gkC) <= gkW / 2 && y > GTOP + 4;
    const corner = x < GX0 + 24 || x > GX1 - 24;
    const p = saved ? 0 : corner ? 2 : 1;
    score += p;
    // 공은 휘어지는 궤적(2차 베지어)을 따라 날아가며 작아지고, 그림자는 땅 위를 따라감.
    // 막히면 골키퍼 손에 맞고 바깥으로 튕겨 떨어지고, 들어가면 그물에 걸려 골라인 안쪽에 떨어짐
    const cx0 = 80 + (x - 80) * 0.35, cy0 = 84 - (84 - y) * 0.15 - 18;
    const put = (bx, by, sc, rot, gy, so) => {
      ball.style.transition = "none"; shadow.style.transition = "none";
      ball.style.transform = `translate(${(bx - 80).toFixed(2)}px, ${(by - 85.6).toFixed(2)}px) scale(${sc.toFixed(3)}) rotate(${rot.toFixed(0)}deg)`;
      shadow.style.transform = `translate(${((bx - 80) * 0.95).toFixed(2)}px, ${(gy - 88).toFixed(2)}px) scale(${(sc * 0.95).toFixed(3)})`; shadow.style.opacity = so.toFixed(2);
    };
    const tween = (ms, f, then) => {
      const st = performance.now();
      const step = now => { const u = Math.min(1, (now - st) / ms); f(u); if (u < 1) anim = requestAnimationFrame(step); else then?.(); };
      anim = requestAnimationFrame(step);
    };
    const sideOut = x < gkC ? -1 : 1;
    tween(330, u => {
      const k = 1 - (1 - u) * (1 - u), a = 1 - k;
      const bx = a * a * 80 + 2 * a * k * cx0 + k * k * x, by = a * a * 85.6 + 2 * a * k * cy0 + k * k * y;
      put(bx, by, 1 - 0.45 * k, 540 * k, 88 + (GLINE - 88) * k, 1 - 0.6 * k);
    }, () => {
      if (saved) tween(470, u => {                       // 손에 맞고 바깥·아래로 튕김 (포물선)
        const bx = x + sideOut * 20 * u, by = y - 10 * Math.sin(u * Math.PI) + (GLINE + 5 - y) * u * u;
        put(bx, by, 0.55 + 0.08 * u, 540 + 400 * u * sideOut, GLINE + 5 * u, 0.4);
      });
      else tween(480, u => {                             // 그물에 걸려 멈췄다가 떨어지며 한 번 튐
        const fall = u < 0.7 ? (u / 0.7) ** 2 : 1 - 0.12 * Math.sin((u - 0.7) / 0.3 * Math.PI);
        const bx = x + (MID - x) * 0.06 * u, by = y + 2 + (GLINE - 3 - y - 2) * fall;
        put(bx, by, 0.55 - 0.05 * u, 540 + 120 * u, GLINE - 3, 0.4);
      });
    });
    // 막을 때는 공 쪽으로 정확히, 먹힐 때는 한 박자 늦게 짧게 몸을 날림
    const dx = Math.max(-26, Math.min(26, (x - gkC) * (saved ? 1 : 0.45)));
    const high = Math.max(0, Math.min(1, (GLINE - y - 10) / 26));          // 높은 공일수록 위로 뜀
    const rot = Math.max(-75, Math.min(75, dx * (2 + high * 1.5)));
    keeper.style.transform = `translate(${dx * 0.7}px, ${-high * 8}px) rotate(${rot}deg)`;
    keeper.querySelectorAll(".gk-arm").forEach(a => {                  // 팔을 머리 위로 뻗음 (몸이 기울면 공 쪽으로 손이 감)
      const L = a.dataset.side === "L", up = Math.abs(dx) > 3 || high > .3;
      a.style.transform = up ? `rotate(${L ? 128 : -128}deg)` : `rotate(${L ? 40 : -40}deg)`;
    });

    const d = dots[shot]; d.className = saved ? "miss" : corner ? "top" : "hit";
    shot++;
    pts.textContent = `${score}점`;
    status.innerHTML = `<b class="${saved ? "down" : "up"}">${saved ? "막혔다!" : corner ? "구석! +2" : "골! +1"}</b>`;
    // 공 궤적
    const trailG = area.querySelector("#shTrailG"), fxG = area.querySelector("#shFx");
    const cx = 80 + (x - 80) * 0.35, cy = 84 - (84 - y) * 0.15 - 18;
    trailG.insertAdjacentHTML("beforeend", `<path class="mg-trail" d="M80 84 Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}" stroke="rgba(255,236,170,.75)" stroke-width="1.6"/><path class="mg-trail" d="M80 84 Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}" stroke="rgba(255,255,255,.9)" stroke-width=".5"/>`);
    setTimeout(() => { trailG.innerHTML = ""; }, 600);
    setTimeout(() => {
      if (saved) burst(fxG, x, y, { n: 10, colors: ["#FFFFFF", "#C6F432", "#DDE3FF"], spread: 9, size: .9 });
      else {
        burst(fxG, x, y, { n: corner ? 22 : 16, spread: corner ? 22 : 16 });
        const fl = area.querySelector("#shFlash"); fl.classList.remove("mg-flash"); void fl.getBoundingClientRect(); fl.classList.add("mg-flash");
        area.classList.remove("mg-shake"); void area.offsetWidth; area.classList.add("mg-shake");
      }
    }, 330);
    setTimeout(() => {
      msg.textContent = saved ? "SAVE" : "GOAL";
      msg.setAttribute("class", `mg-shmsg show ${saved ? "save" : "goal"}`);
      if (!saved) { net.classList.remove("ripple"); void net.getBoundingClientRect(); net.classList.add("ripple"); }
    }, 300);
    setTimeout(() => {
      area.querySelector("#balls").insertAdjacentHTML("beforeend", `<g transform="translate(${x},${y}) scale(.42)" opacity="${saved ? .35 : .7}">${BALL(2.9)}</g>`);
      cancelAnimationFrame(anim);
      ball.style.transition = "none"; ball.style.transform = "";
      shadow.style.transition = "none"; shadow.style.transform = ""; shadow.style.opacity = "";
      keeper.style.transform = "";
      keeper.querySelectorAll(".gk-arm").forEach(a => { a.style.transform = ""; });
      msg.setAttribute("class", "mg-shmsg");
      if (shot >= 5) return done(score >= 8 ? "S" : score >= 6 ? "A" : score >= 4 ? "B" : "C");
      placeGk(); lock = false;
    }, 900);
  };
  ctl.querySelector("[data-act]").addEventListener("click", fire);
  const key = ev => { if (ev.code === "Space" || ev.key === "Enter") { ev.preventDefault(); fire(); } };
  document.addEventListener("keydown", key);
  return () => { cancelAnimationFrame(raf); cancelAnimationFrame(anim); document.removeEventListener("keydown", key); };
}

// ── 패스 ────────────────────────────
// 야간 경기장을 위에서 본 화면. 판정은 누른 순간에 끝나고, 공은 그 뒤를 따라 실제로 굴러가거나 떠서 날아감
// 좌표: 가로 160 × 세로 96
function passPitch() {
  // 잔디: 세로 줄무늬 + 가로 줄무늬를 겹친 체크 무늬, 네 귀퉁이 조명탑의 빛 웅덩이
  // 시간대(방과 후 노을·저녁 조명·주말 오전)에 따라 잔디색과 빛이 달라짐 (드리블·수비·스프린트 훈련과 같은 팔레트)
  const P = pal(), night = TOD === "night";
  const stripes = Array.from({ length: 10 }, (_, i) => `<rect x="${i * 16}" y="0" width="16" height="96" fill="${night ? (i % 2 ? "#1A7C44" : "#1F8C4D") : P.grass[i % 2]}"/>`).join("");
  const cross = Array.from({ length: 6 }, (_, i) => i % 2 ? `<rect x="0" y="${i * 16}" width="160" height="16" fill="rgba(255,255,255,.035)"/>` : "").join("");
  return `<defs>${COMMON_DEFS}
      <radialGradient id="psPool" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="rgba(255,248,215,.2)"/><stop offset="1" stop-color="rgba(255,248,215,0)"/></radialGradient>
      <radialGradient id="psFlood" cx=".5" cy=".46" r=".7"><stop offset="0" stop-color="rgba(255,250,225,.14)"/><stop offset="1" stop-color="rgba(255,250,225,0)"/></radialGradient>
      <radialGradient id="psVig" cx=".5" cy=".5" r=".72"><stop offset=".5" stop-color="rgba(0,0,0,0)"/><stop offset="1" stop-color="rgba(2,6,20,${night ? .62 : .3})"/></radialGradient>
      <linearGradient id="psSun" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${TOD === "pm" ? "rgba(255,196,120,.26)" : "rgba(255,255,240,.16)"}"/><stop offset=".6" stop-color="rgba(255,255,255,0)"/></linearGradient>
      <pattern id="schTurf" width="2.6" height="2.6" patternUnits="userSpaceOnUse"><circle cx=".6" cy=".8" r=".16" fill="rgba(255,255,255,.06)"/><circle cx="1.9" cy="2" r=".14" fill="rgba(0,0,0,.08)"/></pattern>
      <pattern id="psNet" width="1.4" height="1.4" patternUnits="userSpaceOnUse"><path d="M0 0 L1.4 1.4 M1.4 0 L0 1.4" stroke="rgba(255,255,255,.5)" stroke-width=".18"/></pattern>
      <filter id="psSoft"><feGaussianBlur stdDeviation=".7"/></filter>
    </defs>
    ${stripes}${cross}<rect width="160" height="96" fill="url(#schTurf)"/>
    ${night ? `<rect width="160" height="96" fill="url(#psFlood)"/>
    <ellipse cx="6" cy="6" rx="62" ry="44" fill="url(#psPool)"/><ellipse cx="154" cy="6" rx="62" ry="44" fill="url(#psPool)"/>
    <ellipse cx="6" cy="90" rx="62" ry="44" fill="url(#psPool)"/><ellipse cx="154" cy="90" rx="62" ry="44" fill="url(#psPool)"/>`
    : `<rect width="160" height="96" fill="${P.warm}"/><rect width="160" height="96" fill="url(#psSun)"/>`}
    <g fill="none" stroke="rgba(255,255,255,.7)" stroke-width=".55">
      <rect x="3" y="3" width="154" height="90"/><path d="M80 3 V93"/><circle cx="80" cy="48" r="13"/>
      <rect x="3" y="26" width="20" height="44"/><rect x="137" y="26" width="20" height="44"/>
      <rect x="3" y="37" width="7" height="22"/><rect x="150" y="37" width="7" height="22"/>
      <path d="M23 41 A8 8 0 0 1 23 55"/><path d="M137 41 A8 8 0 0 0 137 55"/>
      <path d="M3 6 A3 3 0 0 0 6 3 M154 3 A3 3 0 0 0 157 6 M3 90 A3 3 0 0 1 6 93 M154 93 A3 3 0 0 1 157 90"/>
    </g>
    <circle cx="80" cy="48" r=".9" fill="rgba(255,255,255,.75)"/><circle cx="16" cy="48" r=".6" fill="rgba(255,255,255,.7)"/><circle cx="144" cy="48" r=".6" fill="rgba(255,255,255,.7)"/>
    <g><rect x="-1.6" y="43" width="4.4" height="10" fill="url(#psNet)"/><rect x="157.2" y="43" width="4.4" height="10" fill="url(#psNet)"/>
      <path d="M2.8 43 V53 M157.2 43 V53" stroke="#fff" stroke-width=".9"/></g>
    <g fill="#FF6B1A"><path d="M3 3 v-3 l2.4 1 z"/><path d="M157 3 v-3 l-2.4 1 z"/><path d="M3 93 v3 l2.4 -1 z"/><path d="M157 93 v3 l-2.4 -1 z"/></g>`;
}
// 위에서 살짝 비스듬히 본 선수 (네 조명탑이 만드는 겹그림자, 음영 있는 유니폼, 머리 하이라이트)
function passPlayer(us, num) {
  const fill = us ? "url(#mgShirtO)" : "url(#mgShirtW)", edge = us ? "#FFD7B8" : "#2D3FD1", txt = us ? "#fff" : "#1F2C8F", shorts = us ? "url(#mgNavy)" : "url(#mgBlue)";
  const sock = us ? "#FF6B1A" : "#F4F6FF", n = +num || 0, hv = us ? n % 4 : (n + 2) % 4, hc = n % 5 === 3 ? "#3A2618" : "#17171C";
  const arm = sx => `<path d="${limb([sx * 5.5, .1], [sx * 5.8, 4.4], 1.6, 1.3, .2)}" fill="url(#mgSkin)"/><circle cx="${sx * 5.8}" cy="4.8" r=".8" fill="#E2AE86"/>`;
  return `<ellipse cx=".3" cy="9.9" rx="5.2" ry="1.4" fill="rgba(0,0,0,.32)"/>
    <ellipse cx="1.4" cy="10.1" rx="6.6" ry="1.5" fill="rgba(0,0,0,.14)" transform="rotate(8 1.4 10.1)"/>
    <g class="mgp-body">
      ${arm(-1)}${arm(1)}
      <rect x="-3.1" y="7.6" width="2.3" height="1.9" rx=".4" fill="${sock}"/><rect x=".8" y="7.6" width="2.3" height="1.9" rx=".4" fill="${sock}"/>
      <rect x="-3.1" y="8.1" width="2.3" height=".35" fill="${us ? "#fff" : "#2D3FD1"}" opacity=".8"/><rect x=".8" y="8.1" width="2.3" height=".35" fill="${us ? "#fff" : "#2D3FD1"}" opacity=".8"/>
      <path d="M-3.4 9.9 Q-3.5 9 -2 9 Q-.6 9 -.5 9.9 Z M.5 9.9 Q.6 9 2 9 Q3.5 9 3.4 9.9 Z" fill="#111"/>
      <path d="M-3 9.5 H-1 M1 9.5 H3" stroke="rgba(255,255,255,.55)" stroke-width=".22"/>
      <path d="M-4 5 H4 L3.9 8.4 Q2.4 8.8 .6 8.4 L0 6.6 L-.6 8.4 Q-2.4 8.8 -3.9 8.4 Z" fill="${shorts}"/>
      <path d="M-3.8 5.4 L-3.7 8.3 M3.8 5.4 L3.7 8.3" stroke="${us ? "#FF8A3D" : "#fff"}" stroke-width=".35"/>
      ${SHIRT(fill, edge, num, txt)}
      <rect x="-.9" y="-7.2" width="1.8" height="1.5" fill="#C98C66"/>
      ${headFront(-8.6, 2.65, hv, hc)}
    </g>`;
}
// tall: 세로 휴대폰에서는 경기장을 세워서 그림 (좌표는 그대로, 그룹째 90도 돌리고 선수만 다시 바로 세움)
function passScene(spots, nMates, tall = false) {
  const up = tall ? `<g transform="rotate(-90)">` : "<g>";
  return `<svg viewBox="${tall ? "0 0 96 160" : "0 0 160 96"}" class="mg-svg mgp">${tall ? `<g transform="translate(96,0) rotate(90)">` : "<g>"}${passPitch()}
    <g id="lines"></g><g id="fx"></g>
    ${spots.map((s, i) => [s, i]).sort((a, b) => (a[1] < nMates) - (b[1] < nMates)).map(([s, i]) => i < nMates
      ? `<g class="mgp-mate" data-n="${i + 1}" transform="translate(${s.x.toFixed(1)},${s.y.toFixed(1)})"><circle r="11" fill="transparent"/>${up}${passPlayer(true, i + 1)}
          <g class="mgp-check" transform="translate(0,-15)"><circle r="2.6" fill="#18C964"/><path d="M-1.2 0 L-.3 .9 L1.3 -.9" stroke="#fff" stroke-width=".7" fill="none"/></g></g></g>`
      : `<g class="mgp-foe" data-foe data-i="${i}" transform="translate(${s.x.toFixed(1)},${s.y.toFixed(1)})"><circle r="10" fill="transparent"/>${up}${passPlayer(false, null)}</g></g>`).join("")}
    <g id="pshadow" transform="translate(80,49.4)"><ellipse rx="2" ry=".8" fill="rgba(0,0,0,.45)"/></g>
    <g id="pball" transform="translate(80,48)"><g id="pspin">${BALL(1.8)}</g></g></g>
    <rect width="${tall ? 96 : 160}" height="${tall ? 160 : 96}" fill="url(#psVig)" pointer-events="none"/>
  </svg>`;
}
function passing(area, status, ctl, e, done, lv = 1, tall = false) {
  const limit = (5 + e * 2.5) * [1, 1, 0.92, 0.86, 0.8][lv];   // 다섯 번 패스 (예전 여섯 번의 5/6). 단계가 오를수록 시간이 줄어듦
  const foesN = [0, 2, 3, 4, 5][lv];                          // 상대 수
  const spots = [];
  let sep = lv >= 4 ? 21 : 24, tries = 0;
  const far = (x, y) => spots.every(s => Math.hypot(s.x - x, s.y - y) > sep);
  while (spots.length < 5 + foesN) {
    const x = 14 + Math.random() * 132, y = 17 + Math.random() * 62;
    if (far(x, y) && Math.hypot(x - 80, y - 48) > 9) spots.push({ x, y });
    if (++tries % 400 === 0) sep *= 0.92;                     // 자리가 안 나오면 간격을 조금씩 줄임 (무한 반복 방지)
  }
  area.innerHTML = passScene(spots, 5, tall) + `<div class="mg-hud"><span class="mg-timer"><i id="tbar"></i></span><span id="nx" class="num">다음 1</span></div>`;
  const lines = area.querySelector("#lines"), fx = area.querySelector("#fx"), pball = area.querySelector("#pball"), pspin = area.querySelector("#pspin"),
    pshadow = area.querySelector("#pshadow"), tbar = area.querySelector("#tbar"), nx = area.querySelector("#nx");
  let nextN = 1, mistakes = 0, start = performance.now(), timer, last = { x: 80, y: 48 }, ended = false;
  const markNext = () => area.querySelectorAll("[data-n]").forEach(g => g.classList.toggle("next", +g.dataset.n === nextN));   // 다음에 누를 동료 발밑에 고리
  markNext();
  const foeEls = [...area.querySelectorAll("[data-foe]")];
  // 공: 누를 때마다 목표를 줄 세우고, 앞 패스가 도착하면 다음으로 출발
  const ball = { x: 80, y: 48.5, from: null, to: null, t0: 0, dur: 0, peak: 0, spin: 0, queue: [] };
  const kick = now => {
    const tgt = ball.queue.shift(); if (!tgt) return;
    const d = Math.hypot(tgt.x - ball.x, tgt.y - ball.y);
    ball.from = { x: ball.x, y: ball.y }; ball.to = tgt; ball.t0 = now;
    ball.dur = Math.max(160, Math.min(420, d / 0.2));          // 멀수록 오래 날아감
    ball.peak = d > 48 ? d * 0.11 : d * 0.025;                 // 먼 패스는 띄워서, 짧은 패스는 땅볼로
  };
  const moveBall = now => {
    if (!ball.to && ball.queue.length) kick(now);
    let h = 0;
    if (ball.to) {
      const u = Math.min(1, (now - ball.t0) / ball.dur);
      const lofted = ball.peak > 3;
      const k = lofted ? u : 1 - (1 - u) * (1 - u);              // 땅볼은 마찰로 점점 느려짐
      const px = ball.x;
      ball.x = ball.from.x + (ball.to.x - ball.from.x) * k; ball.y = ball.from.y + (ball.to.y - ball.from.y) * k;
      h = ball.peak * 4 * u * (1 - u);
      ball.spin += (ball.x - px) * 22;
      if (u >= 1) {
        fx.insertAdjacentHTML("beforeend", `<circle class="mgp-ring" cx="${ball.to.x.toFixed(1)}" cy="${ball.to.y.toFixed(1)}" r="6"/>`);
        const r = fx.lastElementChild; setTimeout(() => r.remove(), 520);
        const got = ball.to.el; if (got) { got.classList.add("got"); setTimeout(() => got.classList.remove("got"), 320); }   // 받은 동료가 공을 잡아 세움
        ball.to = null; kick(now);
      }
    }
    // 화면에서 "위"는 세운 경기장에서는 x 쪽이라, 공이 뜨는 방향과 그림자 방향도 바꿔 줌
    const [lx, ly] = tall ? [ball.x - h, ball.y] : [ball.x, ball.y - h];
    const [sx2, sy2] = tall ? [ball.x + 1.3, ball.y] : [ball.x, ball.y + 1.3];
    pball.setAttribute("transform", `translate(${lx.toFixed(2)},${ly.toFixed(2)}) scale(${(1 + h * 0.05).toFixed(3)})`);
    pspin.setAttribute("transform", `rotate(${(ball.spin % 360).toFixed(1)})`);
    pshadow.setAttribute("transform", `translate(${sx2.toFixed(2)},${sy2.toFixed(2)}) scale(${Math.max(0.5, 1 - h * 0.05).toFixed(3)})${tall ? " rotate(90)" : ""}`);
  };
  const tick = now => {
    if (lv >= 3) foeEls.forEach((g, k) => {          // LV.3부터 상대가 패스 길로 움직임
      const s0 = spots[+g.dataset.i], t = (now - start) / 1000;
      g.setAttribute("transform", `translate(${(s0.x + Math.sin(t * 1.7 + k) * 11).toFixed(2)},${(s0.y + Math.cos(t * 1.3 + k * 2) * 8).toFixed(2)})`);
    });
    moveBall(now);
    if (ended) { timer = requestAnimationFrame(tick); return; }
    const left = limit - (now - start) / 1000;
    tbar.style.transform = `scaleX(${Math.max(0, left / limit).toFixed(4)})`;   // 폭 대신 늘이기(매 프레임 배치 계산 안 함)
    tbar.className = left < limit * 0.3 ? "low" : "";
    status.textContent = mistakes ? `실수 ${mistakes}` : "";
    if (left <= 0) return finish();
    timer = requestAnimationFrame(tick);
  };
  const finish = () => {
    if (ended) return; ended = true;
    const used = (performance.now() - start) / 1000, made = nextN - 1;
    done(made === 5 && mistakes === 0 && used < limit * 0.65 ? "S" : made === 5 && mistakes <= 1 ? "A" : made >= 3 ? "B" : "C");
  };
  const flash = (g, label, x, y) => {
    g.classList.remove("bad"); void g.getBBox(); g.classList.add("bad"); setTimeout(() => g.classList.remove("bad"), 280);
    if (label) {
      const [tx, ty] = tall ? [x - 14, y] : [x, y - 14];
      fx.insertAdjacentHTML("beforeend", `<g transform="translate(${tx.toFixed(1)},${ty.toFixed(1)})${tall ? " rotate(-90)" : ""}"><text class="mgp-pop" x="0" y="0">${label}</text></g>`);
      const t = fx.lastElementChild; setTimeout(() => t.remove(), 720);
    }
  };
  area.querySelectorAll("[data-n]").forEach(g => g.addEventListener("pointerdown", () => {
    if (ended) return;
    const s = spots[+g.dataset.n - 1];
    if (+g.dataset.n === nextN) {
      g.classList.add("ok");
      [...lines.children].forEach(l => l.classList.add("old"));
      lines.insertAdjacentHTML("beforeend", `<line x1="${last.x.toFixed(1)}" y1="${last.y.toFixed(1)}" x2="${s.x.toFixed(1)}" y2="${s.y.toFixed(1)}" class="mgp-glow"/><line x1="${last.x.toFixed(1)}" y1="${last.y.toFixed(1)}" x2="${s.x.toFixed(1)}" y2="${s.y.toFixed(1)}" class="mgp-trail"/>`);
      ball.queue.push(tall ? { x: s.x + 8.6, y: s.y - 3.4, el: g } : { x: s.x + 3.4, y: s.y + 8.6, el: g });   // 받는 선수의 발밑
      { const [tx, ty] = tall ? [s.x - 19, s.y] : [s.x, s.y - 19], word = mistakes ? "좋아!" : ["착!", "좋아!", "빠르다!", "하나 더!", "완벽!"][nextN - 1];
        fx.insertAdjacentHTML("beforeend", `<g transform="translate(${tx.toFixed(1)},${ty.toFixed(1)})${tall ? " rotate(-90)" : ""}"><text class="mgp-pop good" x="0" y="0">${word}</text></g>`);
        const t = fx.lastElementChild; setTimeout(() => t.remove(), 720); }
      last = s; nextN++; nx.textContent = nextN <= 5 ? `다음 ${nextN}` : "완료"; markNext();
      if (nextN > 5) { if (!mistakes) burst(fx, s.x, s.y, { n: 16, colors: ["#FFC93C", "#FFFFFF", "#FF6B1A"], spread: 13, size: .9 }); finish(); }
    } else if (!g.classList.contains("ok")) { mistakes++; flash(g, "", 0, 0); }
  }));
  foeEls.forEach(g => g.addEventListener("pointerdown", () => {
    if (ended) return;
    mistakes += 2;
    const m = /translate\(([-\d.]+),([-\d.]+)\)/.exec(g.getAttribute("transform"));
    flash(g, "끊겼다!", +m[1], +m[2]);
    burst(fx, +m[1], +m[2], { n: 10, colors: ["#FF3B4E", "#FFFFFF"], spread: 10, size: .9 });
  }));
  timer = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(timer);
}

// ── 학교 운동장 (드리블·수비·스프린트 훈련 공통) ─────────────
// 프로 경기장이 아니라 방과 후 학교 운동장: 낮은 학교 건물, 초록 그물 펜스, 뒤로 산과 고흥 바다, 조명탑 두 개.
// 시간대: 평일 1 = 방과 후 오후(노을빛), 평일 2 = 저녁(조명), 주말 = 오전(맑은 햇빛)
let TOD = "pm";
const todOf = label => /평일 2/.test(label || "") ? "night" : /주말/.test(label || "") ? "am" : "pm";
const SKY = {
  am:    { sky: ["#6FB6EA", "#A9D6F3", "#E4F3FB"], far: "#94B4C6", near: "#5F9663", near2: "#4C8452", sea: "#4E9FD3", seaHi: "#BFE3F7", bld: "#F3F0E8", bldS: "#D2CCC0", roof: "#8A97A3", win: "#9CC6E6", winF: "#5F7F9C", tree: "#4E8B4A", tree2: "#3D7540",
           fence: "rgba(36,84,58,.55)", post: "#5E6F66", grass: ["#57A949", "#3F933D"], line: "rgba(255,255,255,.72)", haze: "rgba(228,243,251,.55)", warm: "rgba(255,240,200,0)", shadow: "rgba(20,40,20,.32)", vig: .22, sun: { x: .8, y: .22, r: 3.2, c: "#FFFDF2", g: "rgba(255,252,230,.55)" } },
  pm:    { sky: ["#7FA8D6", "#E9C9A6", "#FFC98A"], far: "#9C9AB0", near: "#6E7F5E", near2: "#5A6E4E", sea: "#8FA9C2", seaHi: "#FFE0B0", bld: "#F1E3CE", bldS: "#C9B497", roof: "#7F7A7A", win: "#E9C08E", winF: "#7A6A5E", tree: "#5F7B44", tree2: "#4B663A",
           fence: "rgba(44,74,50,.55)", post: "#665E55", grass: ["#62A843", "#3F8A37"], line: "rgba(255,248,232,.72)", haze: "rgba(255,214,160,.5)", warm: "rgba(255,150,70,.10)", shadow: "rgba(40,24,10,.36)", vig: .3, sun: { x: .76, y: .5, r: 4.2, c: "#FFF1C8", g: "rgba(255,190,110,.6)" } },
  night: { sky: ["#060A1C", "#101A40", "#22305F"], far: "#1A2346", near: "#111934", near2: "#0E152C", sea: "#1A2850", seaHi: "#3D5590", bld: "#3A4466", bldS: "#2A3250", roof: "#22293F", win: "#232C4A", winF: "#151B30", tree: "#14203A", tree2: "#0F182E",
           fence: "rgba(110,170,140,.28)", post: "#3A4560", grass: ["#23733F", "#18592F"], line: "rgba(255,255,255,.6)", haze: "rgba(60,80,140,.35)", warm: "rgba(0,0,0,0)", shadow: "rgba(0,0,0,.45)", vig: .5, moon: { x: .78, y: .2, r: 2.4 } },
};
const pal = () => SKY[TOD];
// 결정적 난수 (그림이 매번 같게)
const rnd = s => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const SCHOOL_DEFS = () => {
  const P = pal();
  return `
  <linearGradient id="schSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.sky[0]}"/><stop offset=".62" stop-color="${P.sky[1]}"/><stop offset="1" stop-color="${P.sky[2]}"/></linearGradient>
  <radialGradient id="schSun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${P.sun ? P.sun.g : "rgba(0,0,0,0)"}"/><stop offset="1" stop-color="rgba(255,255,255,0)"/></radialGradient>
  <linearGradient id="schSea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.seaHi}"/><stop offset=".35" stop-color="${P.sea}"/><stop offset="1" stop-color="${P.sea}"/></linearGradient>
  <linearGradient id="schGrass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.grass[1]}"/><stop offset="1" stop-color="${P.grass[0]}"/></linearGradient>
  <linearGradient id="schHaze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.haze}"/><stop offset="1" stop-color="rgba(255,255,255,0)"/></linearGradient>
  <linearGradient id="schBld" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${P.bld}"/><stop offset="1" stop-color="${P.bldS}"/></linearGradient>
  <pattern id="schMesh" width="2.2" height="2.2" patternUnits="userSpaceOnUse"><path d="M0 0 L2.2 2.2 M2.2 0 L0 2.2" stroke="${P.fence}" stroke-width=".22"/></pattern>
  <pattern id="schTurf" width="2.6" height="2.6" patternUnits="userSpaceOnUse"><circle cx=".6" cy=".8" r=".16" fill="rgba(255,255,255,.06)"/><circle cx="1.9" cy="2" r=".14" fill="rgba(0,0,0,.08)"/></pattern>
  <radialGradient id="schMoon" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="rgba(210,222,255,.28)"/><stop offset="1" stop-color="rgba(210,222,255,0)"/></radialGradient>
  <radialGradient id="schPool" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="rgba(255,248,220,${TOD === "night" ? .28 : 0})"/><stop offset="1" stop-color="rgba(255,248,220,0)"/></radialGradient>
  <linearGradient id="mgBib" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#C9D21C"/><stop offset=".45" stop-color="#EAF53A"/><stop offset="1" stop-color="#B8C21A"/></linearGradient>
  <linearGradient id="mgBib2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2BB673"/><stop offset=".45" stop-color="#4FE39A"/><stop offset="1" stop-color="#239D62"/></linearGradient>
  <linearGradient id="mgDummy" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#E9B814"/><stop offset=".45" stop-color="#FFD53D"/><stop offset="1" stop-color="#D9A60E"/></linearGradient>
  <linearGradient id="mgTrack" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#121A55"/><stop offset=".5" stop-color="#26348F"/><stop offset="1" stop-color="#111850"/></linearGradient>`;
};
// 산 능선 (x0~x1, 바닥 yb, 높이 h)
const ridge = (x0, x1, yb, h, seed, n = 9) => {
  let d = `M${x0} ${yb}`;
  for (let i = 0; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n, y = yb - h * (0.45 + 0.55 * rnd(seed + i * 1.7));
    d += i === 0 ? ` L${x.toFixed(1)} ${y.toFixed(1)}` : ` Q${(x - (x1 - x0) / n / 2).toFixed(1)} ${(y - h * 0.25 * rnd(seed + i)).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d + ` L${x1} ${yb} Z`;
};
// 학교 건물: 3층, 창문 줄, 가운데 현관, 옥상 난간. (bx = 왼쪽, yb = 바닥, w·h)
function schoolBuilding(bx, yb, w, h) {
  const P = pal(), fl = 3, fh = h / (fl + 0.35), cols = Math.max(6, Math.round(w / 4.2));
  let win = "";
  for (let f = 0; f < fl; f++) for (let c = 0; c < cols; c++) {
    const x = bx + 1.2 + c * (w - 2.4) / cols, y = yb - fh * (f + 1) + fh * 0.28, ww = (w - 2.4) / cols - 0.9, hh = fh * 0.46;
    const lit = TOD === "night" && rnd(c * 3.1 + f * 7.7) > 0.72;
    win += `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${ww.toFixed(2)}" height="${hh.toFixed(2)}" fill="${lit ? "#FFD98A" : P.win}"/><rect x="${x.toFixed(2)}" y="${(y + hh * 0.62).toFixed(2)}" width="${ww.toFixed(2)}" height="${(hh * 0.38).toFixed(2)}" fill="${lit ? "#F2B95E" : P.winF}" opacity=".55"/>`;
  }
  const side = Math.min(5, w * 0.08);
  return `<g>
    <path d="M${bx + w} ${yb - h} l${side} ${-side * 0.5} V${yb - side * 0.5} L${bx + w} ${yb} Z" fill="${P.bldS}"/>
    <rect x="${bx}" y="${yb - h}" width="${w}" height="${h}" fill="url(#schBld)"/>
    <rect x="${bx - 0.4}" y="${yb - h - 1}" width="${w + 0.8}" height="1.2" fill="${P.roof}"/>
    ${Array.from({ length: fl }, (_, f) => `<rect x="${bx}" y="${(yb - fh * (f + 1) - 0.2).toFixed(2)}" width="${w}" height=".35" fill="${P.bldS}" opacity=".8"/>`).join("")}
    ${win}
    <rect x="${(bx + w * 0.46).toFixed(2)}" y="${(yb - fh * 0.85).toFixed(2)}" width="${(w * 0.08).toFixed(2)}" height="${(fh * 0.85).toFixed(2)}" fill="${P.winF}"/>
    <rect x="${(bx + w * 0.44).toFixed(2)}" y="${(yb - fh * 0.92).toFixed(2)}" width="${(w * 0.12).toFixed(2)}" height=".6" fill="${P.roof}"/>
  </g>`;
}
const tree = (x, yb, s, seed) => {
  const P = pal();
  return `<g transform="translate(${x.toFixed(1)},${yb.toFixed(1)}) scale(${s.toFixed(2)})"><rect x="-.3" y="-2" width=".6" height="2" fill="#5A4636"/>
    <circle cx="0" cy="-4" r="2.6" fill="${P.tree2}"/><circle cx="-1.3" cy="-3.2" r="1.9" fill="${P.tree}"/><circle cx="1.2" cy="-4.6" r="1.8" fill="${P.tree}"/>${rnd(seed) > .5 ? `<circle cx=".2" cy="-5.6" r="1.4" fill="${P.tree}"/>` : ""}</g>`;
};
// 조명탑: 밤에만 켜짐
const schoolLight = (x, yb, yt) => {
  const on = TOD === "night";
  return `<g><rect x="${x - 0.3}" y="${yt}" width=".6" height="${yb - yt}" fill="${pal().post}"/>
    <rect x="${x - 2.6}" y="${yt - 1.2}" width="5.2" height="1.8" rx=".3" fill="#2A3148"/>
    ${[0, 1, 2].map(i => `<rect x="${x - 2.2 + i * 1.6}" y="${yt - 0.9}" width="1.2" height="1.2" fill="${on ? "#FFFBEA" : "#AEB6C2"}"/>`).join("")}
    ${on ? `<ellipse cx="${x}" cy="${yt}" rx="16" ry="10" fill="url(#mgBloom)" opacity=".85"/>` : ""}</g>`;
};
// 배경 띠 전체: 하늘 → 해·달 → 먼 산 → 바다 → 가까운 산·나무 → 학교 → 조명탑 → 그물 펜스. 아래 끝(yb)부터 잔디
function schoolBackdrop(x0, x1, yt, yb) {
  const P = pal(), H = yb - yt, W = x1 - x0;
  let s = `<rect x="${x0}" y="${yt}" width="${W}" height="${H + 0.5}" fill="url(#schSky)"/>`;
  if (P.sun) { const sx = x0 + W * P.sun.x, sy = yt + H * P.sun.y; s += `<circle cx="${sx}" cy="${sy}" r="${P.sun.r * 6}" fill="url(#schSun)"/><circle cx="${sx}" cy="${sy}" r="${P.sun.r}" fill="${P.sun.c}"/>`; }
  if (P.moon) {
    for (let i = 0; i < 26; i++) s += `<circle cx="${(x0 + W * rnd(i * 2.3)).toFixed(1)}" cy="${(yt + H * 0.6 * rnd(i * 5.1)).toFixed(1)}" r="${(0.14 + rnd(i) * 0.22).toFixed(2)}" fill="#fff" opacity="${(0.35 + rnd(i * 9) * 0.6).toFixed(2)}"/>`;
    const mx = x0 + W * P.moon.x, my = yt + H * P.moon.y;
    s += `<circle cx="${mx}" cy="${my}" r="${P.moon.r * 4}" fill="url(#schMoon)"/><circle cx="${mx}" cy="${my}" r="${P.moon.r}" fill="#F4F1E1"/><circle cx="${mx + 0.9}" cy="${my - 0.5}" r="${P.moon.r * 0.92}" fill="${P.sky[0]}" opacity=".9"/>`;
  }
  const seaTop = yb - H * 0.3, fenceH = Math.min(9, H * 0.3);
  s += `<path d="${ridge(x0, x1, seaTop + 1, H * 0.34, 3, 7)}" fill="${P.far}" opacity=".9"/>`;
  s += `<rect x="${x0}" y="${seaTop}" width="${W}" height="${(yb - seaTop).toFixed(1)}" fill="url(#schSea)"/>`;
  if (P.sun && TOD === "pm") s += `<rect x="${(x0 + W * 0.7).toFixed(1)}" y="${(seaTop + 0.6).toFixed(1)}" width="${(W * 0.24).toFixed(1)}" height=".5" fill="#FFE7BD" opacity=".8"/><rect x="${(x0 + W * 0.74).toFixed(1)}" y="${(seaTop + 1.6).toFixed(1)}" width="${(W * 0.14).toFixed(1)}" height=".4" fill="#FFE7BD" opacity=".6"/>`;
  if (TOD === "night") for (let i = 0; i < 6; i++) s += `<circle cx="${(x0 + W * (0.1 + rnd(i * 4.4) * 0.8)).toFixed(1)}" cy="${(seaTop + 0.8 + rnd(i) * 1.2).toFixed(1)}" r=".28" fill="#FFD98A"/>`;
  // 가까운 산: 가운데가 트여서 바다가 보임
  s += `<path d="${ridge(x0, x0 + W * 0.42, yb - fenceH * 0.4, H * 0.42, 11, 5)}" fill="${P.near}"/>`;
  s += `<path d="${ridge(x0 + W * 0.66, x1, yb - fenceH * 0.4, H * 0.36, 23, 5)}" fill="${P.near2}"/>`;
  // 학교 건물과 나무
  const bw = Math.min(62, W * 0.4), bh = Math.min(17, H * 0.5), bx = x0 + W * 0.17;
  for (let i = 0; i < 4; i++) s += tree(bx - 3 + i * 1.6, yb - fenceH * 0.55, 0.9 + rnd(i) * 0.4, i);
  s += schoolBuilding(bx, yb - fenceH * 0.45, bw, bh);
  for (let i = 0; i < 6; i++) s += tree(bx + bw + 5 + i * 3.4, yb - fenceH * 0.5, 0.8 + rnd(i + 9) * 0.5, i + 9);
  s += schoolLight(x0 + W * 0.13, yb, yt + H * 0.2) + schoolLight(x1 - W * 0.13, yb, yt + H * 0.2);
  // 펜스 아래 덤불 줄 (땅이 바다처럼 보이지 않게)
  const hy = yb - fenceH * 0.5; let hedge = `M${x0} ${yb} L${x0} ${hy.toFixed(1)}`;
  for (let x = x0; x <= x1 + 3; x += 3) hedge += ` Q${(x + 1.5).toFixed(1)} ${(hy - 0.9 - rnd(x) * 0.8).toFixed(1)} ${(x + 3).toFixed(1)} ${hy.toFixed(1)}`;
  s += `<path d="${hedge} L${x1 + 3} ${yb} Z" fill="${P.tree2}"/><rect x="${x0}" y="${(yb - 0.8).toFixed(1)}" width="${W}" height=".8" fill="${P.post}" opacity=".5"/>`;
  // 그물 펜스
  s += `<rect x="${x0}" y="${(yb - fenceH).toFixed(1)}" width="${W}" height="${fenceH.toFixed(1)}" fill="url(#schMesh)"/>`;
  for (let x = x0; x <= x1; x += 9) s += `<rect x="${x.toFixed(1)}" y="${(yb - fenceH).toFixed(1)}" width=".35" height="${fenceH.toFixed(1)}" fill="${P.post}"/>`;
  s += `<rect x="${x0}" y="${(yb - fenceH).toFixed(1)}" width="${W}" height=".35" fill="${P.post}"/>`;
  return s + `<rect x="${x0}" y="${yt}" width="${W}" height="${H}" fill="${P.warm}"/>`;
}
// 접시콘 (납작한 훈련용 콘). 원점 = 바닥 가운데
const discCone = (c = "#FF8A1F") => `<ellipse cx="0" cy=".2" rx="2.6" ry=".7" fill="rgba(0,0,0,.28)"/><path d="M-2.3 0 Q0 -1.9 2.3 0 Q0 .7 -2.3 0 Z" fill="${c}"/><ellipse cx="0" cy="-.85" rx=".7" ry=".25" fill="rgba(0,0,0,.35)"/><path d="M-1.6 -.6 Q0 -1.5 1.2 -.9" stroke="rgba(255,255,255,.55)" stroke-width=".25" fill="none"/>`;
// 훈련용 마네킹 (프리킥 더미): 노란 사람 모양 판 + 기둥 + 받침
function dummySVG() {
  return `<ellipse cx="0" cy="0" rx="5.2" ry="1.4" fill="rgba(0,0,0,.35)"/>
    <rect x="-3.2" y="-.9" width="6.4" height="1.1" rx=".4" fill="#3A3F4A"/><rect x="-.45" y="-6" width=".9" height="5.4" fill="#8C939F"/>
    <path d="M-5.6 -21.6 Q-6.2 -22.8 -4.6 -23.4 L-1.9 -24.2 L1.9 -24.2 L4.6 -23.4 Q6.2 -22.8 5.6 -21.6 L4.4 -13 L3.9 -6 L.9 -6 L0 -10.4 L-.9 -6 L-3.9 -6 L-4.4 -13 Z" fill="url(#mgDummy)" stroke="#1B2A6B" stroke-width=".45" stroke-linejoin="round"/>
    <path d="M-5.2 -19.6 H5.2 L5 -17.8 H-5 Z" fill="#1E2F86" opacity=".9"/>
    <circle cy="-27" r="3" fill="url(#mgDummy)" stroke="#1B2A6B" stroke-width=".45"/>
    <path d="M-4.4 -22.6 Q-4 -23 -2.8 -23.2" stroke="rgba(255,255,255,.6)" stroke-width=".4" fill="none" stroke-linecap="round"/>`;
}
// 코치 (앞모습, 남색 트레이닝복·모자·호루라기). hold: "ball" 공 주머니 / "watch" 스톱워치
function coachSVG(hold = "") {
  return `<ellipse cx="0" cy="0" rx="5.6" ry="1.5" fill="rgba(0,0,0,.35)"/>
    <rect x="-3" y="-11" width="2.6" height="11" rx="1" fill="url(#mgTrack)"/><rect x=".4" y="-11" width="2.6" height="11" rx="1" fill="url(#mgTrack)"/>
    <rect x="-2.7" y="-11" width=".35" height="10.6" fill="rgba(255,255,255,.7)"/><rect x="2.4" y="-11" width=".35" height="10.6" fill="rgba(255,255,255,.7)"/>
    <ellipse cx="-1.7" cy="-.3" rx="2" ry=".9" fill="#F2F2F2"/><ellipse cx="1.7" cy="-.3" rx="2" ry=".9" fill="#F2F2F2"/>
    <path d="M-5 -22 L-2 -23.6 Q0 -22.4 2 -23.6 L5 -22 L4.4 -10.4 L-4.4 -10.4 Z" fill="url(#mgTrack)"/>
    <path d="M0 -22.6 V-10.6" stroke="rgba(255,255,255,.5)" stroke-width=".3"/>
    <rect x="-6.3" y="-21.6" width="1.8" height="9" rx=".8" fill="url(#mgTrack)"/><rect x="4.5" y="-21.6" width="1.8" height="${hold ? 5 : 9}" rx=".8" fill="url(#mgTrack)" ${hold ? `transform="rotate(-50 5.4 -21)"` : ""}/>
    <circle cx="-5.4" cy="-12" r="1" fill="url(#mgSkin)"/>
    ${hold === "watch" ? `<circle cx="9.1" cy="-24.6" r="1.6" fill="#E9ECF2" stroke="#2A3148" stroke-width=".35"/><path d="M9.1 -24.6 V-25.6" stroke="#2A3148" stroke-width=".3"/><circle cx="8.6" cy="-23.6" r="1" fill="url(#mgSkin)"/>`
      : hold === "ball" ? `<circle cx="8.8" cy="-23.6" r="1" fill="url(#mgSkin)"/>` : ""}
    <path d="M-1 -22.6 L0 -18.6 L1 -22.6" stroke="#ECEFF6" stroke-width=".25" fill="none"/><circle cx="0" cy="-18.4" r=".55" fill="#C9CED8"/>
    <circle cy="-26" r="3.1" fill="url(#mgSkin)"/>
    <path d="M-3.4 -26.6 Q-3.3 -30.2 0 -30 Q3.3 -30.2 3.4 -26.6 Z" fill="#1A2470"/><path d="M-3.6 -26.7 H4.6 Q4.2 -25.9 3 -26 H-3.6 Z" fill="#141B55"/>
    <circle cx="-1.2" cy="-25.4" r=".38" fill="#1B1B1F"/><circle cx="1.2" cy="-25.4" r=".38" fill="#1B1B1F"/><path d="M-.9 -23.8 Q0 -23.5 .9 -23.8" stroke="#8A4A38" stroke-width=".35" fill="none"/>`;
}
// 공 주머니 (그물망)
const ballBag = () => `<ellipse cx="0" cy="0" rx="4" ry="1" fill="rgba(0,0,0,.3)"/>${[[-2, -1.6], [1.6, -1.7], [0, -3.6], [-1.4, -5.2], [1.5, -5.3]].map(([x, y]) => `<g transform="translate(${x},${y})">${BALL(1.7)}</g>`).join("")}
  <path d="M-3.6 -1 Q-3.8 -5.6 -1 -7.2 L1 -7.2 Q3.8 -5.6 3.6 -1 Z" fill="none" stroke="rgba(30,40,40,.55)" stroke-width=".25" stroke-dasharray=".6 .5"/><path d="M0 -7.2 V-8.6" stroke="#333" stroke-width=".3"/>`;

// ── 드리블 ──────────────────────────
// 내 등 뒤에서 본 원근 화면. 수비는 멀리 지평선에서 달려와 점점 커짐
// 판정은 예전과 같음: 수비 위치(fy) 74~92 구간에서 같은 줄이면 부딪힘
// tall: 세로 휴대폰용 화면 (좌우를 조금 잘라 내고 위아래를 늘림. 판정 규칙은 같음)
let DRB, DR_ME_Y, DR_VB, DR_TALL = false;
const drY = fy => DRB.HOR + (DRB.BOT - DRB.HOR) * Math.pow(Math.max(0, (fy + 10) / 110), 1.55);
function drSetup(tall) {
  DR_TALL = !!tall;
  DRB = tall ? { VPY: 16, HOR: 46, BOT: 178, ME: 83 } : { VPY: 6, HOR: 25, BOT: 96, ME: 83 };
  DR_ME_Y = drY(DRB.ME);
  DR_VB = tall ? "16 0 128 178" : "0 0 160 96";
}
drSetup(false);
const drS = y => (y - DRB.VPY) / (DR_ME_Y - DRB.VPY);            // 원근 배율 (내 자리 = 1)
const drX = (lanePos, y) => 80 + (lanePos - 1) * 40 * drS(y);
function drRunner(front, legId, kit = "") {
  // front: 앞에서 본 선수 / 아니면 뒤에서 본 나. 발 위치가 원점. kit "bib": 주황 훈련복 위에 노란 조끼를 입은 우리 팀 동료
  const bib = kit === "bib" || kit === "bib2", white = front && !bib;
  const shirt = white ? SHIRT("url(#mgShirtW)", "#2D3FD1", null)
    : SHIRT("url(#mgShirtO)", "#FFD7B8", null) + (bib ? `<path d="M-3.7 -4.7 L-1.8 -5.8 Q0 -4.3 1.8 -5.8 L3.7 -4.7 L3.95 5.9 L-3.95 5.9 Z" fill="url(#${kit === "bib2" ? "mgBib2" : "mgBib"})" stroke="${kit === "bib2" ? "#1E8A55" : "#9EA514"}" stroke-width=".3"/><path d="M-3.4 -1 H3.5 M-3.6 2.4 H3.7" stroke="rgba(120,130,10,.35)" stroke-width=".3"/>` : "");
  const shorts = white ? "url(#mgBlue)" : "url(#mgNavy)", sock = white ? "#F4F6FF" : "#FF6B1A", sleeve = white ? "#E9ECF6" : "#F06318";
  const arm = side => { const x = side === "L" ? -5.6 : 5.6;
    return `<g class="mgd-arm${side}"><path d="${limb([x, -20.8], [x * 1.02, -16.4], 2.3, 1.9, .3)}" fill="${sleeve}"/><path d="M${x - 1} -16.7 H${x + 1}" stroke="rgba(0,0,30,.25)" stroke-width=".4"/>
      <path d="${limb([x * 1.02, -16.3], [x * .98, -11.6], 1.75, 1.4, .25)}" fill="url(#mgSkin)"/><circle cx="${x * .98}" cy="-11.1" r=".9" fill="#E2AE86"/></g>`; };
  const leg = (x, cls) => `<g class="${cls}"><path d="${limb([x, -8.2], [x, -1.2], 2.7, 2, .5)}" fill="url(#mgSkin)"/>
      <path d="${limb([x, -4.4], [x, -.9], 2.5, 2.2, 0)}" fill="${sock}"/><rect x="${x - 1.25}" y="-4.1" width="2.5" height=".45" fill="${white ? "#2D3FD1" : "#fff"}" opacity=".85"/>
      ${front ? `<path d="M${x - 1.8} .2 Q${x - 1.9} -1.3 ${x} -1.4 Q${x + 1.9} -1.3 ${x + 1.8} .2 Q${x} .7 ${x - 1.8} .2 Z" fill="#111"/><path d="M${x - 1.1} -.7 L${x + .9} -.4" stroke="rgba(255,255,255,.6)" stroke-width=".3"/>`
        : `<path d="M${x - 1.5} -1.6 Q${x - 1.8} .2 ${x - 1.1} .4 H${x + 1.1} Q${x + 1.8} .2 ${x + 1.5} -1.6 Q${x} -1.1 ${x - 1.5} -1.6 Z" fill="#111"/><rect x="${x - .3}" y="-1.8" width=".6" height=".7" rx=".1" fill="#FF6B1A"/>`}</g>`;
  return `<ellipse cx="0" cy="0" rx="6" ry="1.6" fill="rgba(0,0,0,.4)"/>
    <g class="mgd-arms">${arm("L")}${arm("R")}</g>
    <g ${legId ? `id="${legId}"` : ""} class="mgd-legs">${leg(-2, "mgd-legL")}${leg(2, "mgd-legR")}</g>
    <path d="M-4 -11 H4 L4.1 -7.2 Q2.4 -6.8 .5 -7.2 L0 -8.6 L-.5 -7.2 Q-2.4 -6.8 -4.1 -7.2 Z" fill="${shorts}"/>
    <path d="M-3.85 -10.6 L-3.9 -7.4 M3.85 -10.6 L3.9 -7.4" stroke="${white ? "#fff" : "#FF8A3D"}" stroke-width=".35"/>
    <g transform="translate(0,-16.5) scale(1.05)">${shirt}</g>
    <rect x="-1.1" y="-23.4" width="2.2" height="1.6" fill="#C98C66"/>
    ${front ? headFront(-25, 3.2, bib ? 2 : 1) : headBack(-25, 3.2)}`;
}
function drCone() {
  return `<ellipse cx="0" cy="0" rx="4.6" ry="1.3" fill="rgba(0,0,0,.4)"/><path d="M-4.4 0 H4.4 L3.6 -1.2 H-3.6 Z" fill="#E2560C"/>
    <path d="M-3 -1.2 L0 -11 L3 -1.2 Z" fill="#FF7A1F"/><path d="M-2 -4.4 H2 L1.5 -6.4 H-1.5 Z" fill="#fff"/>`;
}
function dribbleScene(tall = false) {
  drSetup(tall);
  const P = pal(), edge = (o, y) => drX(o, y).toFixed(2);
  // 양옆 접시콘 (드리블할 때는 잔디와 같이 흘러감)
  const cones = Array.from({ length: 16 }, (_, i) => {
    const fy = Math.floor(i / 2) * 15 - 10, y = drY(fy), out = y >= DRB.BOT + 2 || fy < -8;
    return `<g class="drc" transform="${out ? "translate(-50,-50)" : `translate(${drX(i % 2 ? 2.85 : -0.85, y).toFixed(2)},${y.toFixed(2)}) scale(${(drS(y) * 1.05).toFixed(3)})`}">${discCone(i % 2 ? "#FFB020" : "#FF7A1F")}</g>`;
  }).join("");
  return `<svg viewBox="${DR_VB}" class="mg-svg mgd sch-${TOD}">
    <defs>${COMMON_DEFS}${STADIUM_DEFS}${SCHOOL_DEFS()}
      <radialGradient id="drVig" cx=".5" cy=".6" r=".8"><stop offset=".6" stop-color="rgba(0,0,0,0)"/><stop offset="1" stop-color="rgba(0,0,0,${P.vig})"/></radialGradient>
    </defs>
    ${schoolBackdrop(0, 160, 0, DRB.HOR)}
    <rect x="0" y="${DRB.HOR}" width="160" height="${DRB.BOT - DRB.HOR}" fill="url(#schGrass)"/><rect x="0" y="${DRB.HOR}" width="160" height="${DRB.BOT - DRB.HOR}" fill="url(#schTurf)"/>
    <ellipse cx="80" cy="${DR_ME_Y.toFixed(1)}" rx="70" ry="${((DRB.BOT - DRB.HOR) * 0.45).toFixed(1)}" fill="url(#schPool)"/>
    <g id="drStripes"></g><g id="drSpeed"></g>
    <g fill="none" stroke="${P.line}" stroke-width=".45" opacity=".55">
      <path d="M${edge(-0.5, DRB.HOR)} ${DRB.HOR} L${edge(-0.5, DRB.BOT)} ${DRB.BOT}"/><path d="M${edge(2.5, DRB.HOR)} ${DRB.HOR} L${edge(2.5, DRB.BOT)} ${DRB.BOT}"/>
      <path d="M${edge(0.5, DRB.HOR)} ${DRB.HOR} L${edge(0.5, DRB.BOT)} ${DRB.BOT}" stroke-dasharray="1.6 2.4" opacity=".6"/><path d="M${edge(1.5, DRB.HOR)} ${DRB.HOR} L${edge(1.5, DRB.BOT)} ${DRB.BOT}" stroke-dasharray="1.6 2.4" opacity=".6"/>
    </g>
    <rect x="0" y="${DRB.HOR}" width="160" height="${tall ? 26 : 14}" fill="url(#schHaze)"/>
    <g transform="translate(80,${DRB.HOR + 0.6})"><path d="M-5 0 V-3.6 H5 V0" fill="none" stroke="#fff" stroke-width=".55"/><rect x="-5" y="-3.6" width="10" height="3.6" fill="rgba(255,255,255,.18)"/><path d="M-5 -3.6 L-4 -2.4 H4 L5 -3.6" fill="none" stroke="rgba(255,255,255,.5)" stroke-width=".25"/></g>
    <g id="drProps">${drAt(-1.05, -4, coachSVG())}${drAt(3.15, -6, ballBag())}${drAt(3.4, 2, `<rect x="-1" y="-3.2" width="1.2" height="3.2" rx=".4" fill="#4FB3E8"/><rect x=".6" y="-3" width="1.2" height="3" rx=".4" fill="#F05A5A"/>`)}</g>
    <g id="drCones">${cones}</g>
    <g id="drBack"></g>
    <g id="drMe" transform="translate(80,${DR_ME_Y.toFixed(2)})"><g id="drLean">
      <g id="drBall" transform="translate(5,-1.2)"><ellipse id="drBallSh" cx="0" cy="1.4" rx="2" ry=".7" fill="rgba(0,0,0,.45)"/><g id="drBallB">${BALL(1.8)}</g></g>
      <g class="mgd-me">${drRunner(false, "drLegs")}</g>
    </g></g>
    <g id="drFront"></g>
    <g id="drFx"></g>
    <rect width="160" height="${DRB.BOT}" fill="url(#drVig)" pointer-events="none"/>
  </svg>`;
}
const drAt = (lp, fy, inner) => { const y = drY(fy); return `<g transform="translate(${drX(lp, y).toFixed(2)},${y.toFixed(2)}) scale(${(drS(y) * 1.05).toFixed(3)})">${inner}</g>`; };
// 접시콘 위치: fy(깊이) 0~120을 일정 간격으로 (drift: 흘러간 거리)
function drPlaceCones(g, drift = 0) {
  [...g.children].forEach((c, i) => {
    const k = Math.floor(i / 2), fy = ((k * 15 + drift) % 120) - 10, y = drY(fy);
    if (y >= DRB.BOT + 2 || fy < -8) { c.setAttribute("transform", "translate(-50,-50)"); return; }
    c.setAttribute("transform", `translate(${drX(i % 2 ? 2.85 : -0.85, y).toFixed(2)},${y.toFixed(2)}) scale(${(drS(y) * 1.05).toFixed(3)})`);
  });
}
function dribble(area, status, ctl, e, done, lv = 1, tall = false) {
  const DURATION = 12000;
  const speed = (34 - e * 10) * [1, 1, 1.18, 1.3, 1.42][lv];   // 단계가 오를수록 수비가 빨라짐
  const gapMs = (820 - e * 220) * [1, 1, 0.9, 0.95, 0.88][lv];
  const pairP = [0, 0, 0, 0.3, 0.45][lv];                       // LV.3부터 두 명이 한꺼번에 막음
  area.innerHTML = `<div class="mgd-wrap" id="lanes">${dribbleScene(tall)}</div>
    <div class="mg-hud"><span class="mg-timer"><i id="tbar"></i></span><span id="hits" class="num">건드림 0</span></div>`;
  const conesG = area.querySelector("#drCones");
  ctl.innerHTML = `<button class="btn mg-dir" data-l><span class="ar">◀</span> 왼쪽</button><button class="btn mg-dir" data-r>오른쪽 <span class="ar">▶</span></button>`;
  const lanes = area.querySelector("#lanes"), tbar = area.querySelector("#tbar"), hitsEl = area.querySelector("#hits");
  const stripesG = area.querySelector("#drStripes"), backG = area.querySelector("#drBack"), frontG = area.querySelector("#drFront"), fxG = area.querySelector("#drFx");
  const meG = area.querySelector("#drMe"), leanG = area.querySelector("#drLean"), legs = area.querySelector("#drLegs"),
    legL = legs.querySelector(".mgd-legL"), legR = legs.querySelector(".mgd-legR"), ballG = area.querySelector("#drBall"), ballB = area.querySelector("#drBallB"), ballSh = area.querySelector("#drBallSh");
  // 잔디 줄무늬 (수비가 다가오는 속도와 같이 흘러감)
  const N = 9;
  stripesG.innerHTML = Array.from({ length: N }, (_, i) => `<polygon fill="${i % 2 ? "rgba(255,255,255,.055)" : "rgba(0,0,0,.05)"}"/>`).join("");
  const polys = [...stripesG.children];
  const speedG = area.querySelector("#drSpeed");
  const SL = [-1.55, -1.25, -0.95, 2.95, 3.25, 3.55];
  speedG.innerHTML = SL.map(() => `<line class="mg-speed"/>`).join("");
  const slines = [...speedG.children];
  const armsMe = area.querySelector("#drMe .mgd-arms");
  let lane = 1, px = 80, hits = 0, foes = [], start = performance.now(), last = start, spawnAt = start + 400, raf, run = 0, stumble = 0;
  const setLane = n => { lane = Math.max(0, Math.min(2, n)); };
  ctl.querySelector("[data-l]").addEventListener("pointerdown", () => setLane(lane - 1));
  ctl.querySelector("[data-r]").addEventListener("pointerdown", () => setLane(lane + 1));
  const key = ev => { if (ev.key === "ArrowLeft") setLane(lane - 1); if (ev.key === "ArrowRight") setLane(lane + 1); };
  document.addEventListener("keydown", key);
  // 밀기 또는 화면 왼쪽·오른쪽 누르기
  let sx = null;
  lanes.addEventListener("pointerdown", ev => { sx = ev.clientX; });
  lanes.addEventListener("pointerup", ev => {
    if (sx == null) return;
    const dx = ev.clientX - sx, r = lanes.getBoundingClientRect();
    if (Math.abs(dx) > 30) setLane(lane + (dx > 0 ? 1 : -1));
    else setLane(lane + (ev.clientX - r.left > r.width / 2 ? 1 : -1));
    sx = null;
  });
  const dust = (x, y, s) => {
    fxG.insertAdjacentHTML("beforeend", `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s.toFixed(2)})">${Array.from({ length: 7 }, (_, i) =>
      `<circle class="mgd-dust" r="${(0.9 + (i % 3) * 0.5).toFixed(1)}" style="--dx:${(Math.cos(i * 0.9) * 8).toFixed(1)}px;--dy:${(-2 - (i % 4) * 2).toFixed(1)}px"/>`).join("")}</g>`);
    const g = fxG.lastElementChild; setTimeout(() => g.remove(), 650);
  };
  const loop = now => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const flow = speed * 3;                                        // 수비가 다가오는 속도 (fy 단위/초)
    // 잔디 줄무늬
    const phase = ((now - start) / 1000 * flow / 120) % 1;
    polys.forEach((pg, i) => {
      const a = ((i + phase) / N) * 120 - 10, b = ((i + 1 + phase) / N) * 120 - 10;
      const ya = drY(a), yb = Math.min(DRB.BOT, drY(b));
      if (ya >= DRB.BOT) { pg.setAttribute("points", ""); return; }
      pg.setAttribute("points", `${drX(-1, ya).toFixed(1)},${ya.toFixed(1)} ${drX(3, ya).toFixed(1)},${ya.toFixed(1)} ${drX(3, yb).toFixed(1)},${yb.toFixed(1)} ${drX(-1, yb).toFixed(1)},${yb.toFixed(1)}`);
    });
    drPlaceCones(conesG, (now - start) / 1000 * flow);
    // 양옆 속도선
    slines.forEach((ln, i) => {
      const a = ((i * 0.37 + phase * 2.2) % 1) * 120 - 10, ya = drY(a), yb = Math.min(DRB.BOT, drY(a + 7));
      if (ya >= DRB.BOT) { ln.setAttribute("x1", 0); ln.setAttribute("x2", 0); ln.setAttribute("y1", 0); ln.setAttribute("y2", 0); return; }
      ln.setAttribute("x1", drX(SL[i], ya).toFixed(1)); ln.setAttribute("y1", ya.toFixed(1)); ln.setAttribute("x2", drX(SL[i], yb).toFixed(1)); ln.setAttribute("y2", yb.toFixed(1));
      ln.setAttribute("stroke-width", (0.25 + drS(yb) * 0.5).toFixed(2));
    });
    // 수비 등장 (예전과 같은 규칙)
    if (now >= spawnAt) {
      const first = Math.floor(Math.random() * 3);
      const ls = Math.random() < pairP ? [first, (first + 1 + Math.floor(Math.random() * 2)) % 3] : [first];
      for (const l of ls) {
        const cone = ls.length === 1 && Math.random() < 0.25;
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.setAttribute("class", "mgd-foe");
        g.innerHTML = `<g class="mgd-foeB">${cone ? drCone() : dummySVG()}</g>`;      // 훈련용 마네킹 또는 콘
        backG.insertBefore(g, backG.firstChild);                   // 새로 온 수비는 멀리 있으니 뒤에 그림
        foes.push({ el: g, body: g.firstChild, l, y: -10, hit: false, cone, ph: Math.random() * 6, front: false });
      }
      spawnAt = now + gapMs * (ls.length > 1 ? 1.25 : 1) * (0.7 + Math.random() * 0.6);
    }
    for (const f of foes) {
      f.y += flow * dt;
      const y = drY(f.y), s = drS(y);
      if (!f.front && f.y > DRB.ME) { f.front = true; frontG.insertBefore(f.el, frontG.firstChild); }   // 나를 지나치면 내 앞쪽(화면 가까이)에 그림
      f.el.setAttribute("transform", `translate(${drX(f.l, y).toFixed(2)},${y.toFixed(2)}) scale(${(s * 1.05).toFixed(3)})`);
      if (!f.cone && !f.hit) {
        const sw = Math.sin(now / 70 + f.ph) * 26;
        const lg = f.body.querySelector(".mgd-legs");
        if (lg) { lg.children[0].setAttribute("transform", `rotate(${sw.toFixed(1)} -2 -8)`); lg.children[1].setAttribute("transform", `rotate(${(-sw).toFixed(1)} 2 -8)`); }
        const am = f.body.querySelector(".mgd-arms");
        if (am) { am.children[0].setAttribute("transform", `rotate(${(-sw * 0.9).toFixed(1)} -5.6 -20)`); am.children[1].setAttribute("transform", `rotate(${(sw * 0.9).toFixed(1)} 5.6 -20)`); }
      }
      if (!f.hit && f.y > 74 && f.y < 92 && f.l === lane) {
        f.hit = true; hits++; stumble = 1;
        f.el.classList.add("hit");
        f.body.setAttribute("transform", f.cone ? `rotate(${px < drX(f.l, drY(f.y)) ? 78 : -78})` : `rotate(${f.l >= 1 ? -32 : 32})`);   // 마네킹은 기울고, 콘은 넘어짐
        lanes.classList.remove("shake"); void lanes.offsetWidth; lanes.classList.add("shake");
        dust(px, DR_ME_Y, 1.4);
        burst(fxG, px, DR_ME_Y - 8, { n: 9, colors: ["#FFFFFF", "#FFD53D", "#FF8A1F"], spread: 10, size: 1 });
        hitsEl.textContent = `건드림 ${hits}`;
      }
    }
    foes = foes.filter(f => { if (f.y > 110) { f.el.remove(); return false; } return true; });
    // 나: 줄 이동은 판정상 즉시, 화면에서는 부드럽게 미끄러짐
    const tx = drX(lane, DR_ME_Y);
    const vx = (tx - px);
    px += vx * (1 - Math.exp(-dt * 20));
    run += dt * 15;
    stumble = Math.max(0, stumble - dt * 2.4);
    const sw = Math.sin(run) * 30;
    legL.setAttribute("transform", `rotate(${sw.toFixed(1)} -2 -8)`); legR.setAttribute("transform", `rotate(${(-sw).toFixed(1)} 2 -8)`);
    if (armsMe) { armsMe.children[0].setAttribute("transform", `rotate(${(-sw * 0.9).toFixed(1)} -5.6 -20)`); armsMe.children[1].setAttribute("transform", `rotate(${(sw * 0.9).toFixed(1)} 5.6 -20)`); }
    const bob = Math.abs(Math.sin(run)) * 0.9;
    meG.setAttribute("transform", `translate(${px.toFixed(2)},${(DR_ME_Y - bob).toFixed(2)})`);
    leanG.setAttribute("transform", `rotate(${Math.max(-14, Math.min(14, vx * 0.5 + Math.sin(now / 40) * stumble * 10)).toFixed(1)})`);
    // 공: 발끝에서 톡톡 치고 나감
    const touch = Math.abs(Math.sin(run * 0.5));
    ballG.setAttribute("transform", `translate(${(4.5 + Math.sin(run * 0.5) * 1.2).toFixed(2)},${(-1.4 - touch * 2.2).toFixed(2)})`);
    ballB.setAttribute("transform", `rotate(${(run * 60 % 360).toFixed(0)})`);
    ballSh.setAttribute("cy", (1.4 + touch * 2.2).toFixed(2));
    const left = (DURATION - (now - start)) / 1000;
    tbar.style.transform = `scaleX(${Math.max(0, left / 12).toFixed(4)})`;
    if (left <= 0) return done(hits === 0 ? "S" : hits === 1 ? "A" : hits <= 3 ? "B" : "C");
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); document.removeEventListener("keydown", key); };
}

// ── 드리블 3D (CSS 3D) ─────────────────
// 잔디 바닥을 실제로 눕히고(rotateX) 마네킹·콘·나를 그 위에 세움. 판정 규칙은 2D와 같음(fy 74~92 에서 같은 줄이면 건드림).
// 무거운 폰을 위해: 바닥 무늬는 한 번만 그려 통째로 밀고(transform), 물체는 transform 하나로만 옮김. 배경은 그림 한 장(img).
// 처음 2초 평균이 너무 느리면 다음부터는 2D로 (localStorage gfc_dr3d = "off")
const D3 = { ANG: 81, LANE: 140, ME: 190, LEN: 3200, K: 12 };
const dr3dOn = () => { try { if (/[?&]dr2d\b/.test(location.search)) return false; if (/[?&]dr3d\b/.test(location.search)) return true; return localStorage.getItem("gfc_dr3d") !== "off" && !matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };
const d3d = fy => fy <= 83 ? D3.ME + (83 - fy) * D3.K : D3.ME - (fy - 83) * 9;   // 2D 판정 좌표(fy) → 바닥 위 거리
function dr3dScene(tall, world = "", props = true) {
  drSetup(true);
  const P = pal(), HOR = DRB.HOR;
  const sky = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="16 0 128 ${HOR + 1}" preserveAspectRatio="xMidYMax slice" width="640" height="${Math.round((HOR + 1) * 5)}"><defs>${COMMON_DEFS}${STADIUM_DEFS}${SCHOOL_DEFS()}</defs>${schoolBackdrop(0, 160, 0, HOR)}
    <rect x="0" y="${HOR}" width="160" height="2" fill="${P.grass[0]}"/>
    ${props ? drAt(-1.05, -4, coachSVG()) + drAt(3.15, -6, ballBag()) : ""}</svg>`;
  drSetup(tall);
  const g = P.grass, dc = [];
  for (let y = 60; y < 3500; y += 300) for (const sx of [-1, 1]) dc.push(`<i class="dc${sx > 0 ? " b" : ""}" style="left:calc(50% ${sx < 0 ? "-" : "+"} 222px);top:${y}px"></i>`);
  return `<div class="d3st" style="--ar:${tall ? "128/178" : "160/96"}">
    <svg class="d3defs" width="0" height="0" viewBox="${tall ? "0 0 128 178" : "0 0 160 96"}"><defs>${COMMON_DEFS}${SCHOOL_DEFS()}</defs></svg>
    <div class="d3shk" id="d3shk">
      <img class="d3sky" alt="" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(sky)}">
      <div class="d3view"><div class="d3cam" id="d3cam"><div class="d3ground">
        <div class="d3tile" id="d3tile" style="background:repeating-linear-gradient(to bottom,${g[0]} 0 150px,${g[1]} 150px 300px)"><i class="d" style="left:calc(50% - 70px)"></i><i class="d" style="left:calc(50% + 70px)"></i>${dc.join("")}</div>
        <div class="d3box"></div><i class="ln" style="left:calc(50% - 210px);background:${P.line}"></i><i class="ln" style="left:calc(50% + 210px);background:${P.line}"></i>
        ${world}<div class="d3obs" id="d3obs"></div>
      </div></div></div>
      <div class="d3haze" style="--hz-c:${P.haze}"></div><div class="d3spd" id="d3spd">${"<i></i>".repeat(6)}</div><div class="d3vig"></div><div class="d3red" id="d3red"></div>
    </div></div>`;
}
const d3Art = {
  dummy: () => `<svg viewBox="-7 -31 14 32" height="168"><g class="d3b">${dummySVG()}</g></svg>`,
  cone: () => `<svg viewBox="-5 -12 10 13" height="64"><g class="d3b">${drCone()}</g></svg>`,
  me: () => `<svg viewBox="-8 -30 16 31" height="185"><g class="d3bob">${drRunner(false, "", "")}</g></svg>`,
  ball: () => `<svg viewBox="-3.2 -3.2 6.4 6.6" height="30"><ellipse cx="0" cy="3" rx="2.6" ry=".6" fill="rgba(0,0,0,.35)"/><g class="d3spin">${BALL(2.9)}</g></svg>`,
};
function d3Place(el, x, d) {
  if (!el._w) { el._w = el.offsetWidth; el._h = el.offsetHeight; }
  el.style.transform = `translate3d(${(500 + x - el._w / 2).toFixed(1)}px,${(D3.LEN - d - el._h).toFixed(1)}px,0) rotateX(-${D3.ANG}deg)`;
}
function d3Make(box, kind, x, d) { const e = document.createElement("div"); e.className = "d3ob"; e.innerHTML = d3Art[kind](); box.appendChild(e); d3Place(e, x, d); return e; }
// 사파리: perspective를 CSS 변수로 주면 값이 바뀌어도 다시 그리지 않아 평평하게 남는 일이 있음(실기기).
// 그래서 원근 값은 .d3view에 직접 넣고, 높이를 아직 모를 때(0)는 건드리지 않음(CSS 기본값 600px로 그려 둠)
function d3Fit(st) {
  const H = st.clientHeight || st.clientWidth * 1.39; if (H < 60) return;
  const hz = Math.round(H * 0.3), v = st.querySelector(".d3view"), p = Math.round(H * 0.82) + "px";
  st.style.setProperty("--hz", hz + "px");
  if (v && v.style.perspective !== p) {
    v.style.perspective = p; v.style.perspectiveOrigin = `50% ${hz}px`;
    const c = st.querySelector(".d3cam"); if (c && !c.style.transform) c.style.transform = "translateZ(0)";   // 사파리가 3D를 새로 그리게 살짝 건드림
  }
}
// 창 크기가 정해지거나 바뀔 때마다 원근을 다시 맞춤 (처음엔 높이가 0일 수 있음)
// 시작 0.6초 뒤부터 2초 동안 평균 프레임을 재서, 26 미만이면 다음부터 2D로
function d3Meter() {
  let a = 0, n = 0, fin = false;
  return now => {
    if (fin) return; if (!a) a = now + 600; if (now < a) return; n++;
    if (now - a >= 2000) { fin = true; if (n / ((now - a) / 1000) < 26) { try { localStorage.setItem("gfc_dr3d", "off"); } catch { /* 저장 불가 */ } } }
  };
}
// 3D가 제대로 그려졌는지: 원근이 먹으면 바닥 윗끝이 지평선(위 30%) 근처, 아니면 바닥이 화면 맨 위까지 덮음.
// 평평하게 그려지는 브라우저면 다음부터 2D로 바꾸고 bad()를 부름
function d3Check(st, bad) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!st.isConnected) return;
    const r = st.getBoundingClientRect(), g = st.querySelector(".d3ground")?.getBoundingClientRect();
    if (!g || r.height < 60) return;
    if (g.top - r.top < r.height * 0.15) { try { localStorage.setItem("gfc_dr3d", "off"); } catch { /* 저장 불가 */ } bad?.(); }
  }));
}
const d3Watch = st => { d3Fit(st); if (typeof ResizeObserver !== "function") return null; const ro = new ResizeObserver(() => d3Fit(st)); ro.observe(st); return ro; };
function dribble3dPreview(area, tall, bad) {
  area.innerHTML = dr3dScene(tall);
  const st = area.querySelector(".d3st"), box = area.querySelector("#d3obs");
  d3Watch(st);
  d3Check(st, bad);
  requestAnimationFrame(() => { [[0, 52, "dummy"], [2, 30, "cone"], [1, 6, "dummy"]].forEach(([l, fy, k]) => d3Make(box, k, (l - 1) * D3.LANE, d3d(fy))); d3Make(box, "ball", 16, D3.ME + 26); d3Make(box, "me", 0, D3.ME); });
}
function dribble3d(area, status, ctl, e, done, lv = 1, tall = false) {
  const DURATION = 12000;
  const speed = (34 - e * 10) * [1, 1, 1.18, 1.3, 1.42][lv];   // 2D와 같은 값
  const gapMs = (820 - e * 220) * [1, 1, 0.9, 0.95, 0.88][lv];
  const pairP = [0, 0, 0, 0.3, 0.45][lv];
  area.innerHTML = dr3dScene(tall) + `<div class="mg-hud"><span class="mg-timer"><i id="tbar"></i></span><span id="hits" class="num">건드림 0</span></div>`;
  ctl.innerHTML = `<button class="btn mg-dir" data-l><span class="ar">◀</span> 왼쪽</button><button class="btn mg-dir" data-r>오른쪽 <span class="ar">▶</span></button>`;
  const st = area.querySelector(".d3st"), box = area.querySelector("#d3obs"), tile = area.querySelector("#d3tile"), cam = area.querySelector("#d3cam"),
    shk = area.querySelector("#d3shk"), red = area.querySelector("#d3red"), tbar = area.querySelector("#tbar"), hitsEl = area.querySelector("#hits");
  const ro = d3Watch(st);
  const me = d3Make(box, "me", 0, D3.ME), ball = d3Make(box, "ball", 16, D3.ME + 26);
  me.style.zIndex = 5;
  const meter = d3Meter();
  let lane = 1, mx = 0, camX = 0, lean = 0, leanT = 0, scroll = 0, hits = 0, foes = [], start = performance.now(), last = start, spawnAt = start + 400, raf, frames = 0;
  const setLane = n => { const m = Math.max(0, Math.min(2, n)); leanT = (n > lane ? 1 : -1) * (m === lane ? 1.5 : 4.5); lane = m; };
  ctl.querySelector("[data-l]").addEventListener("pointerdown", () => setLane(lane - 1));
  ctl.querySelector("[data-r]").addEventListener("pointerdown", () => setLane(lane + 1));
  const key = ev => { if (ev.key === "ArrowLeft") setLane(lane - 1); if (ev.key === "ArrowRight") setLane(lane + 1); };
  document.addEventListener("keydown", key);
  let sx = null;
  st.addEventListener("pointerdown", ev => { sx = ev.clientX; });
  st.addEventListener("pointerup", ev => {
    if (sx == null) return;
    const dx = ev.clientX - sx, r = st.getBoundingClientRect();
    if (Math.abs(dx) > 30) setLane(lane + (dx > 0 ? 1 : -1));
    else setLane(lane + (ev.clientX - r.left > r.width / 2 ? 1 : -1));
    sx = null;
  });
  const loop = now => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; frames++;
    const flow = speed * 3;
    scroll = (scroll + flow * D3.K * dt) % 300; tile.style.transform = `translateY(${scroll.toFixed(1)}px)`;
    if (now >= spawnAt) {                                          // 수비 등장 (2D와 같은 규칙)
      const first = Math.floor(Math.random() * 3);
      const ls = Math.random() < pairP ? [first, (first + 1 + Math.floor(Math.random() * 2)) % 3] : [first];
      for (const l of ls) {
        const cone = ls.length === 1 && Math.random() < 0.25;
        const el = d3Make(box, cone ? "cone" : "dummy", (l - 1) * D3.LANE, d3d(-10));
        el.style.opacity = "0";
        foes.push({ el, l, y: -10, hit: false, cone });
      }
      spawnAt = now + gapMs * (ls.length > 1 ? 1.25 : 1) * (0.7 + Math.random() * 0.6);
    }
    for (const f of foes) {
      f.y += flow * dt;
      d3Place(f.el, (f.l - 1) * D3.LANE, d3d(f.y));
      if (f.y < 4) f.el.style.opacity = ((f.y + 10) / 14).toFixed(2); else if (f.el.style.opacity !== "") f.el.style.opacity = f.hit ? ".5" : "";
      f.el.style.zIndex = f.y > 83 ? 6 : 1;
      if (!f.hit && f.y > 74 && f.y < 92 && f.l === lane) {
        f.hit = true; hits++; hitsEl.textContent = `건드림 ${hits}`;
        f.el.style.opacity = ".5"; f.el.querySelector(".d3b").setAttribute("transform", f.cone ? `rotate(${f.l <= lane ? -78 : 78})` : `rotate(${f.l >= 1 ? -24 : 24})`);
        shk.classList.remove("hit"); void shk.offsetWidth; shk.classList.add("hit");
        red.classList.add("on"); setTimeout(() => red.classList.remove("on"), 60);
      }
    }
    foes = foes.filter(f => { if (f.y > 110) { f.el.remove(); return false; } return true; });
    mx += ((lane - 1) * D3.LANE - mx) * (1 - Math.exp(-dt * 14));
    d3Place(me, mx, D3.ME); d3Place(ball, mx + 16 + Math.sin(now / 160) * 3, D3.ME + 26);
    lean += (leanT - lean) * Math.min(1, dt * 8); leanT *= Math.pow(0.02, dt);
    camX += (-mx * 0.55 - camX) * Math.min(1, dt * 6);
    cam.style.transform = `translateX(${camX.toFixed(1)}px) rotateZ(${(-lean).toFixed(2)}deg) rotateY(${(lean * 0.5).toFixed(2)}deg)`;
    const el = now - start, left = (DURATION - el) / 1000;
    if (frames === 1) start = now;                                    // 첫 프레임부터 재기
    meter(now);
    tbar.style.transform = `scaleX(${Math.max(0, left / 12).toFixed(4)})`;
    if (left <= 0) { st.classList.add("d3stop"); return done(hits === 0 ? "S" : hits === 1 ? "A" : hits <= 3 ? "B" : "C"); }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); document.removeEventListener("keydown", key); ro?.disconnect(); st.classList.add("d3stop"); };
}

// ── 웨이트 ──────────────────────────
// 야간 체력실, 옆에서 본 스쿼트. 원이 줄어드는 판정 규칙(반지름 26→4, 목표 10)은 예전과 같고, 화면에는 0.8배로 그림
let WT = { CX: 129, CY: 44, K: 0.8 };
// tall: 세로 휴대폰에서는 타이밍 원을 선수 아래 바닥 쪽에 둠
const wtSetup = tall => { WT = tall ? { CX: 71, CY: 118, K: 0.8, VB: "20 0 102 150", H: 150, BX: 26, DX: 34, Z: 1.14 } : { CX: 129, CY: 44, K: 0.8, VB: "0 0 160 96", H: 96, BX: 8, DX: 14, Z: 1.14 }; };
const wtZ = pt => [72 + (pt[0] - 72) * WT.Z, 78 + (pt[1] - 78) * WT.Z];      // 선수 그룹 좌표 → 화면 좌표
const lerp = (a, b, t) => a + (b - a) * t;
function wtPose(q) {
  // q: 0 = 가장 깊이 앉은 자세, 1 = 다 일어선 자세
  const A = [70, 77];
  const K = [lerp(80, 71, q), lerp(67, 64, q)];
  const H = [lerp(66, 70, q), lerp(64, 51, q)];
  const S = [lerp(75, 71, q), lerp(51, 36.5, q)];
  const head = [S[0] + lerp(4.2, 2.4, q), S[1] - lerp(4.2, 5.4, q)];
  const bar = [S[0] - 3.4, S[1] - 0.4];              // 바는 목 뒤 등 위에 얹힘
  const E = [S[0] - 6.2, S[1] + 4.6];
  const hand = [bar[0] - 1.6, bar[1] + 0.4];
  return { A, K, H, S, head, bar, E, hand, toe: [76.5, 78] };
}
function weightScene(tall = false) {
  wtSetup(tall);
  const bricks = Array.from({ length: 9 }, (_, r) => Array.from({ length: 12 }, (_, c) =>
    `<rect x="${c * 14 + (r % 2) * 7 - 7}" y="${r * 7 + 2}" width="13.2" height="6.2" rx=".6" fill="rgba(255,255,255,${(0.025 + ((r * 7 + c * 3) % 5) * 0.006).toFixed(3)})"/>`).join("")).join("");
  const p = wtPose(1);
  // 학교 체력단련실 창문: 시간대(방과 후 노을·저녁·주말 오전)에 따라 바깥 하늘과 들어오는 빛이 달라짐
  const P = pal(), night = TOD === "night", wx = tall ? 5 : 1.5, ww = tall ? 17 : 11.5, wy = 20, wh = 25;
  const win = `<g transform="translate(${wx},${wy})">
      <rect x="-.8" y="-.8" width="${ww + 1.6}" height="${wh + 1.6}" rx=".6" fill="#2B3355"/>
      <rect width="${ww}" height="${wh}" fill="url(#wtSky)"/>
      ${night ? `<circle cx="${ww * 0.68}" cy="6" r="1.7" fill="#E8EEFF" opacity=".9"/><circle cx="${ww * 0.68 + 0.8}" cy="5.6" r="1.5" fill="${P.sky[1]}"/>`
        : `<circle cx="${ww * (TOD === "pm" ? 0.3 : 0.7)}" cy="${TOD === "pm" ? 14.5 : 6}" r="${TOD === "pm" ? 2.6 : 2}" fill="${TOD === "pm" ? "#FFB45A" : "#FFF6D0"}" opacity=".95"/>`}
      <path d="M0 ${wh - 7} Q${ww * 0.25} ${wh - 12} ${ww * 0.5} ${wh - 8.5} T${ww} ${wh - 9} V${wh} H0 Z" fill="${P.far}"/>
      <rect y="${wh - 5.2}" width="${ww}" height="1.6" fill="${P.sea}"/>
      <path d="M0 ${wh - 3.6} Q${ww * 0.5} ${wh - 5.4} ${ww} ${wh - 3.2} V${wh} H0 Z" fill="${P.near}"/>
      <path d="M${ww / 2} 0 V${wh} M0 ${wh * 0.45} H${ww}" stroke="#2B3355" stroke-width=".7"/>
      <rect width="${ww}" height="${wh}" fill="rgba(255,255,255,.05)"/>
    </g>
    ${night ? "" : `<path d="M${wx} ${wy + wh} L${wx + ww} ${wy + wh} L${wx + ww + 30} ${WT.H} L${wx + 6} ${WT.H} Z" fill="${TOD === "pm" ? "rgba(255,190,120,.09)" : "rgba(255,250,225,.08)"}"/>
    <rect width="160" height="${WT.H}" fill="${TOD === "pm" ? "rgba(255,150,70,.06)" : "rgba(210,235,255,.07)"}"/>`}`;
  return `<svg viewBox="${WT.VB}" class="mg-svg mgw">
    <defs>
      <linearGradient id="wtWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B1030"/><stop offset="1" stop-color="#1A2350"/></linearGradient>
      <linearGradient id="wtSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.sky[0]}"/><stop offset=".6" stop-color="${P.sky[1]}"/><stop offset="1" stop-color="${P.sky[2]}"/></linearGradient>
      <radialGradient id="wtSpot" cx=".44" cy="0" r=".9"><stop offset="0" stop-color="rgba(255,236,200,.32)"/><stop offset=".5" stop-color="rgba(255,236,200,.08)"/><stop offset="1" stop-color="rgba(255,236,200,0)"/></radialGradient>
      <linearGradient id="wtSteel" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5C6680"/><stop offset=".5" stop-color="#C9D1DE"/><stop offset="1" stop-color="#5C6680"/></linearGradient>
      <radialGradient id="wtPlate" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#3A3F52"/><stop offset="1" stop-color="#14161F"/></radialGradient>
      <radialGradient id="wtVig" cx=".45" cy=".5" r=".8"><stop offset=".55" stop-color="rgba(0,0,0,0)"/><stop offset="1" stop-color="rgba(0,0,0,.55)"/></radialGradient>
      <filter id="wtSoft"><feGaussianBlur stdDeviation=".8"/></filter>
      <linearGradient id="wtMirror" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2A3466"/><stop offset=".5" stop-color="#1A2250"/><stop offset="1" stop-color="#121838"/></linearGradient>
      <linearGradient id="wtCone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(255,240,205,.2)"/><stop offset="1" stop-color="rgba(255,240,205,.02)"/></linearGradient>
      <linearGradient id="wtFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1A1E30"/><stop offset="1" stop-color="#0B0D16"/></linearGradient>
      <linearGradient id="wtShirt" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#C94A0C"/><stop offset=".45" stop-color="#FF7A2A"/><stop offset="1" stop-color="#E35A12"/></linearGradient>
      <linearGradient id="wtShorts" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#121A5A"/><stop offset=".5" stop-color="#2A3AA8"/><stop offset="1" stop-color="#141E66"/></linearGradient>
      ${COMMON_DEFS}
      <filter id="wtGlow"><feGaussianBlur stdDeviation="1.1" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    <rect width="160" height="${WT.H}" fill="url(#wtWall)"/>${bricks}
    <rect x="0" y="9" width="160" height="5" fill="#FF6B1A" opacity=".85"/><rect x="0" y="14" width="160" height="1.2" fill="#1F2C8F"/>
    <text x="${WT.BX}" y="12.9" class="mgw-banner">GOHEUNG FC · STRENGTH</text>
    ${win}
    <!-- 거울과 벽 소품 -->
    <rect x="96" y="22" width="${tall ? 22 : 58}" height="40" rx="1" fill="url(#wtMirror)" stroke="#2B3355" stroke-width=".8"/>
    <path d="M100 24 L106 24 L98 60 L96 60 Z M110 24 L113 24 L105 60 L102 60 Z" fill="rgba(255,255,255,.05)"/>
    <g transform="translate(${tall ? 34 : 24},28)"><rect x="-9" y="-6" width="18" height="12" rx="1" fill="#1A2048" stroke="#FF6B1A" stroke-width=".5"/>
      <text y="-1" text-anchor="middle" class="mgw-poster">땀은</text><text y="3.4" text-anchor="middle" class="mgw-poster">배신하지 않는다</text></g>
    <g transform="translate(${tall ? 40 : 34},52)">${[0, 1, 2].map(i => `<rect x="${-7 + i * 5}" y="-1" width="1" height="8" fill="#5C6680"/><circle cx="${-6.5 + i * 5}" cy="${2 + (i % 2)}" r="${3.4 - i * 0.6}" fill="url(#wtPlate)" stroke="#2B3047" stroke-width=".4"/>`).join("")}</g>
    <!-- 천장 조명 -->
    <g transform="translate(72,15.2)"><rect x="-9" y="0" width="18" height="1.6" rx=".5" fill="#2B3047"/><rect x="-8" y="1.4" width="16" height=".9" fill="#FFF8E2"/></g>
    <path d="M64 17 L80 17 L104 78 L40 78 Z" fill="url(#wtCone)"/>
    <!-- 바닥 매트 -->
    <rect x="0" y="78" width="160" height="${WT.H - 78}" fill="url(#wtFloor)"/>
    <rect x="0" y="78" width="160" height="2.4" fill="rgba(255,255,255,.035)"/>
    ${Array.from({ length: 9 }, (_, i) => `<path d="M${i * 20} 78 L${i * 20 - 6} ${WT.H}" stroke="rgba(255,255,255,.06)" stroke-width=".5"/>`).join("")}
    <path d="M0 78 H160" stroke="rgba(255,255,255,.14)" stroke-width=".5"/>
    <!-- 덤벨 거치대와 초크통 -->
    <g transform="translate(${WT.DX},70)"><rect x="-10" y="0" width="22" height="8" rx="1" fill="#1D2236"/>${[-6, 0, 6].map(x => `<g transform="translate(${x + 1},-1)"><rect x="-3" y="-.8" width="6" height="1.6" fill="#8A93AA"/><rect x="-3.6" y="-2.2" width="1.8" height="4.4" rx=".5" fill="#2B3047"/><rect x="1.8" y="-2.2" width="1.8" height="4.4" rx=".5" fill="#2B3047"/></g>`).join("")}</g>
    <g transform="translate(100,78)"><path d="M-4 0 L-3 -6 H3 L4 0 Z" fill="#3A4060"/><ellipse cy="-6" rx="3.2" ry=".9" fill="#E9ECF5"/></g>
    <!-- 스쿼트 랙 -->
    <rect width="160" height="96" fill="url(#wtSpot)"/>
    <g transform="translate(72,78) scale(${WT.Z}) translate(-72,-78)">
    <g fill="url(#wtSteel)"><rect x="54" y="26" width="2.6" height="52" rx=".6"/><rect x="86" y="26" width="2.6" height="52" rx=".6"/></g>
    <rect x="54" y="26" width="34.6" height="2" rx=".6" fill="#5C6680"/>
    <rect x="52" y="58" width="39" height="1.6" rx=".6" fill="#8A93AA" opacity=".8"/>
    <ellipse cx="72" cy="78.4" rx="13" ry="1.6" fill="rgba(0,0,0,.5)"/>
    <!-- 선수 -->
    <g id="wtBody" stroke-linejoin="round">
      <path id="wtShin" fill="url(#mgSkin)" stroke="#B9805C" stroke-width=".25"/>
      <path id="wtSock" fill="#FF6B1A"/>
      <path id="wtShoe" fill="#111"/>
      <path id="wtShoeHi" fill="none" stroke="#FF6B1A" stroke-width=".5"/>
      <path id="wtThigh" fill="url(#wtShorts)" stroke="#0E1446" stroke-width=".3"/>
      <path id="wtTorso" fill="url(#wtShirt)" stroke="#B4430B" stroke-width=".3"/>
      <path id="wtUpper" fill="#F06318"/>
      <path id="wtFore" fill="url(#mgSkin)"/>
      <circle id="wtHead" r="3.6" fill="url(#mgSkin)"/>
      <path id="wtHair" fill="#17171C"/>
      <circle id="wtEar" r=".8" fill="#D99E76"/>
      <path id="wtBand" fill="none" stroke="#FFFFFF" stroke-width=".9"/>
      <circle id="wtEye" r=".42" fill="#1D1712"/><path id="wtBrow" stroke="#22160F" stroke-width=".42" stroke-linecap="round" fill="none"/><path id="wtNose" fill="#E2AE86"/><path id="wtMouth" stroke="#8A4A38" stroke-width=".35" fill="none" stroke-linecap="round"/>
    </g>
    <!-- 바벨 (옆에서 보면 원판이 정면으로 보임) -->
    <g id="wtBar" transform="translate(${p.bar[0]},${p.bar[1]})"><g id="wtPlates">
      <circle cx="1" cy=".4" r="5.6" fill="#0B0C12"/>
      <circle r="5.6" fill="url(#wtPlate)" stroke="#FF6B1A" stroke-width="1.1"/>
      <text y="3.1" text-anchor="middle" class="mgw-kg">20KG</text>
      <circle r="3.9" fill="none" stroke="rgba(255,255,255,.14)" stroke-width=".4"/>
      <path d="M-3.6 -1.5 A3.9 3.9 0 0 1 -1 -3.7" fill="none" stroke="rgba(255,255,255,.35)" stroke-width=".5" stroke-linecap="round"/>
      <circle r="1.6" fill="url(#wtSteel)"/><circle r=".6" fill="#14161F"/>
    </g></g>
    </g>
    <g id="wtFx"></g>
    <!-- 타이밍 원 -->
    <g transform="translate(${WT.CX},${WT.CY})">
      <circle r="${(26 * WT.K).toFixed(1)}" fill="rgba(5,8,26,.55)" stroke="rgba(255,255,255,.08)"/>
      <circle r="${(10 * WT.K).toFixed(1)}" class="mg-target" fill="rgba(255,107,26,.12)"/>
      <circle id="ring" r="${(26 * WT.K).toFixed(1)}" class="mg-ring"/>
      <text id="wtRep" y="-24.5" text-anchor="middle" class="mgw-rep">REP 1 / 5</text>
    </g>
    <text id="wtMsg" x="${WT.CX}" y="${WT.CY + 3}" text-anchor="middle" class="mg-shmsg mgw-msg"></text>
    <rect width="160" height="${WT.H}" fill="url(#wtVig)" pointer-events="none"/>
  </svg>
  <div class="mg-hud"><span class="mg-dots" id="dots">${"<i></i>".repeat(5)}</span><span id="pts" class="num">0점</span></div>`;
}
// a에서 b로 가는 팔다리: 시작 굵기 wa, 끝 굵기 wb, 가운데가 bulge만큼 불룩한 근육 모양
function limb(a, b, wa, wb, bulge = 0.6) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], wm = (wa + wb) / 2 + bulge;
  const P = (pt, w, sgn) => `${(pt[0] + nx * w / 2 * sgn).toFixed(2)} ${(pt[1] + ny * w / 2 * sgn).toFixed(2)}`;
  return `M${P(a, wa, 1)} Q${P(m, wm * 1.08, 1)} ${P(b, wb, 1)} L${P(b, wb, -1)} Q${P(m, wm * 1.08, -1)} ${P(a, wa, -1)} Z`;
}
function wtDraw(root, q, tilt = 0) {
  const p = wtPose(q), $ = id => root.querySelector(id);
  $("#wtShin").setAttribute("d", limb(p.K, p.A, 4.4, 2.8, 1.1));
  const sk = [lerp(p.K[0], p.A[0], 0.7), lerp(p.K[1], p.A[1], 0.7)];
  $("#wtSock").setAttribute("d", limb(sk, [p.A[0], p.A[1] - 0.4], 3.5, 3, 0));
  $("#wtShoe").setAttribute("d", `M${p.A[0] - 2.6} ${p.A[1] + 1.4} Q${p.A[0] - 2.4} ${p.A[1] - 1.6} ${p.A[0]} ${p.A[1] - 1.5} H${p.A[0] + 2.4} Q${p.toe[0] + 0.6} ${p.toe[1] - 0.8} ${p.toe[0] + 0.4} ${p.toe[1] + 0.4} L${p.toe[0] + 0.4} ${p.toe[1] + 0.9} H${p.A[0] - 2.6} Z`);
  $("#wtShoeHi").setAttribute("d", `M${p.A[0] - 1.6} ${p.A[1] + 0.2} L${p.toe[0] - 0.6} ${p.toe[1] - 0.1}`);
  $("#wtThigh").setAttribute("d", limb(p.H, p.K, 6.6, 4.8, 1.2));
  // 몸통: 등은 곧게, 가슴은 둥글게
  const tdx = p.H[0] - p.S[0], tdy = p.H[1] - p.S[1], tl = Math.hypot(tdx, tdy), nx = -tdy / tl, ny = tdx / tl;
  const pt = (o, w) => [o[0] + nx * w, o[1] + ny * w];
  const s1 = pt(p.S, -3.9), s2 = pt(p.S, 4.2), h1 = pt(p.H, -3.6), h2 = pt(p.H, 3.4), mid = [(p.S[0] + p.H[0]) / 2, (p.S[1] + p.H[1]) / 2], chest = pt(mid, 5.4);
  $("#wtTorso").setAttribute("d", `M${s1[0].toFixed(2)} ${s1[1].toFixed(2)} Q${pt(p.S, 0)[0].toFixed(2)} ${(pt(p.S, 0)[1] - 1.4).toFixed(2)} ${s2[0].toFixed(2)} ${s2[1].toFixed(2)} Q${chest[0].toFixed(2)} ${chest[1].toFixed(2)} ${h2[0].toFixed(2)} ${h2[1].toFixed(2)} L${h1[0].toFixed(2)} ${h1[1].toFixed(2)} Z`);
  $("#wtUpper").setAttribute("d", limb(p.S, p.E, 3.6, 2.8, 0.8));
  $("#wtFore").setAttribute("d", limb(p.E, p.hand, 2.6, 2, 0.5));
  const h = $("#wtHead"); h.setAttribute("cx", p.head[0].toFixed(2)); h.setAttribute("cy", p.head[1].toFixed(2));
  const [hx, hy] = p.head;
  $("#wtHair").setAttribute("d", `M${hx - 3.7} ${hy - 0.2} Q${hx - 3.6} ${hy - 4.4} ${hx} ${hy - 4} Q${hx + 3.4} ${hy - 4.2} ${hx + 3.6} ${hy - 1.4} Q${hx + 1} ${hy - 2.6} ${hx - 1.6} ${hy - 1.6} Q${hx - 2.8} ${hy - 1} ${hx - 3.7} ${hy - 0.2} Z`);
  const ear = $("#wtEar"); ear.setAttribute("cx", (hx - 0.6).toFixed(2)); ear.setAttribute("cy", (hy + 0.2).toFixed(2));
  $("#wtBand").setAttribute("d", `M${hx - 3.6} ${hy - 1.2} Q${hx} ${hy - 2.8} ${hx + 3.5} ${hy - 1.9}`);
  const eye = $("#wtEye"); eye.setAttribute("cx", (hx + 2).toFixed(2)); eye.setAttribute("cy", (hy - .1).toFixed(2));
  $("#wtBrow").setAttribute("d", `M${(hx + 1.3).toFixed(2)} ${(hy - 1.05).toFixed(2)} L${(hx + 2.8).toFixed(2)} ${(hy - .75 - (1 - q) * .3).toFixed(2)}`);
  $("#wtNose").setAttribute("d", `M${(hx + 3.4).toFixed(2)} ${(hy).toFixed(2)} L${(hx + 4.2).toFixed(2)} ${(hy + 1.1).toFixed(2)} L${(hx + 3.3).toFixed(2)} ${(hy + 1.3).toFixed(2)} Z`);
  $("#wtMouth").setAttribute("d", `M${(hx + 2.2).toFixed(2)} ${(hy + 2.2).toFixed(2)} L${(hx + 3.2).toFixed(2)} ${(hy + 2.1).toFixed(2)}`);
  $("#wtBar").setAttribute("transform", `translate(${p.bar[0].toFixed(2)},${p.bar[1].toFixed(2)})`);
  $("#wtPlates").setAttribute("transform", `rotate(${tilt.toFixed(1)})`);
  return p;
}
function weight(area, status, ctl, e, done, lv = 1, tall = false) {
  area.innerHTML = weightScene(tall);
  const svg = area.querySelector("svg"), ring = area.querySelector("#ring"), dots = area.querySelectorAll("#dots i"), ptsEl = area.querySelector("#pts"),
    repEl = area.querySelector("#wtRep"), msg = area.querySelector("#wtMsg"), fx = area.querySelector("#wtFx"), body = area.querySelector("#wtBody");
  const baseDur = (1300 + e * 300) * [1, 1, 0.85, 0.8, 0.72][lv];   // 단계가 오를수록 원이 빨리 줄어듦
  const tol = (1.6 + e * 1.4) * (lv >= 4 ? 0.8 : 1);                // LV.4 판정 범위 좁아짐
  let dur = baseDur;
  const nextDur = () => { dur = lv >= 3 ? baseDur * (0.75 + Math.random() * 0.5) : baseDur; };   // LV.3부터 속도가 매번 바뀜
  let rep = 0, score = 0, t0 = performance.now(), raf, lock = false, rLogic = 26, streak = 0;   // streak: 연속 '완벽' 횟수
  // 자세: q를 목표로 부드럽게 따라감 (스프링). 들어 올릴 때는 결과에 따라 빠르기·흔들림이 다름
  let q = 1, qv = 0, qTarget = 1, stiff = 60, tilt = 0, tiltV = 0, shakeUntil = 0, lift = null;
  const loop = now => {
    const dt = Math.min(0.05, (now - (loop.last || now)) / 1000); loop.last = now;
    if (!lock) {
      const k = ((now - t0) % dur) / dur;
      rLogic = 26 - k * 22;
      ring.setAttribute("r", (rLogic * WT.K).toFixed(2));
      qTarget = 1 - 0.85 * Math.min(1, k * 1.15);                  // 원이 줄어드는 동안 천천히 앉음
      stiff = 70;
    } else if (lift) {
      const u = (now - lift.t) / 1000;
      if (lift.pts === 0) qTarget = u < 0.16 ? 0.42 : 0.12;          // 버티다 다시 주저앉음
      else qTarget = 1;
      stiff = lift.pts === 2 ? 420 : lift.pts === 1 ? 160 : 120;
    }
    // 감쇠 스프링 (완벽할수록 단단하게, 살짝 넘쳤다가 자리 잡음)
    const damp = 2 * Math.sqrt(stiff) * (lift?.pts === 2 ? 0.55 : 0.9);
    qv += (stiff * (qTarget - q) - damp * qv) * dt; q += qv * dt;
    q = Math.max(0, Math.min(1.04, q));
    tiltV += (-90 * tilt - 9 * tiltV) * dt; tilt += tiltV * dt;
    const shake = now < shakeUntil ? Math.sin(now / 22) * 0.8 : 0;
    body.setAttribute("transform", `translate(${shake.toFixed(2)},0)`);
    wtDraw(svg, Math.min(1, q), tilt + shake * 2);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  const chalk = p => {
    const hz = wtZ(p.hand);
    fx.insertAdjacentHTML("beforeend", `<g transform="translate(${hz[0].toFixed(1)},${hz[1].toFixed(1)})">${Array.from({ length: 8 }, (_, i) =>
      `<circle class="mgw-chalk" r="${(0.8 + (i % 3) * 0.5).toFixed(1)}" style="--dx:${(Math.cos(i * 0.8) * 9).toFixed(1)}px;--dy:${(Math.sin(i * 0.8) * 6 - 4).toFixed(1)}px"/>`).join("")}</g>`);
    const g = fx.lastElementChild; setTimeout(() => g.remove(), 700);
  };
  const press = () => {
    if (lock) return; lock = true;
    const err = Math.abs(rLogic - 10);
    const pts = err <= tol ? 2 : err <= tol * 2.2 ? 1 : 0;
    score += pts;
    dots[rep].className = pts === 2 ? "top" : pts === 1 ? "hit" : "miss";
    rep++;
    ptsEl.textContent = `${score}점`;
    streak = pts === 2 ? streak + 1 : 0;
    status.innerHTML = `<b class="${pts ? "up" : "down"}">${pts === 2 ? (streak >= 2 ? `완벽! ${streak}번 연속` : "완벽!") : pts === 1 ? "좋아" : "자세가 무너졌다"}</b>`;
    ring.classList.add(pts === 2 ? "perfect" : pts === 1 ? "good" : "miss");
    lift = { pts, t: performance.now() };
    if (pts) { tiltV = pts === 2 ? 70 : 30; chalk(wtPose(q)); } else shakeUntil = performance.now() + 380;
    if (pts === 2) {
      const pb = wtZ(wtPose(1).bar);
      fx.insertAdjacentHTML("beforeend", `<circle class="mg-shock" cx="${WT.CX}" cy="${WT.CY}" r="${(10 * WT.K).toFixed(1)}"/><circle class="mg-shock" cx="${pb[0].toFixed(1)}" cy="${pb[1].toFixed(1)}" r="7"/>`);
      burst(fx, pb[0], pb[1] - 4, { n: 14 + Math.min(3, streak - 1) * 5, spread: 14 + Math.min(3, streak - 1) * 3 });   // 연속으로 완벽하면 더 크게
      const sh = [...fx.querySelectorAll(".mg-shock")]; setTimeout(() => sh.forEach(x => x.remove()), 650);
    }
    if (pts >= 1) {
      const hd = wtZ(wtPose(q).head);
      fx.insertAdjacentHTML("beforeend", `<g transform="translate(${hd[0].toFixed(1)},${(hd[1] + 1).toFixed(1)})">${[0, 1, 2].map(i => `<path class="mg-sweat" d="M0 -1 Q.8 .2 0 .8 Q-.8 .2 0 -1 Z" style="--dx:${(i - 1) * 3 + 2}px;animation-delay:${i * 60}ms"/>`).join("")}</g>`);
      const sw = fx.lastElementChild; setTimeout(() => sw.remove(), 900);
    }
    msg.textContent = pts === 2 ? "PERFECT" : pts === 1 ? "GOOD" : "MISS";
    msg.setAttribute("class", `mg-shmsg mgw-msg show ${pts ? "goal" : "save"}`);
    setTimeout(() => {
      ring.classList.remove("perfect", "good", "miss"); msg.setAttribute("class", "mg-shmsg mgw-msg");
      if (rep >= 5) return done(score >= 8 ? "S" : score >= 6 ? "A" : score >= 3 ? "B" : "C");   // 다섯 번, 최대 10점
      repEl.textContent = `REP ${rep + 1} / 5`;
      lift = null; t0 = performance.now(); nextDur(); lock = false;
    }, 480);
  };
  ctl.querySelector("[data-act]").addEventListener("click", press);
  const key = ev => { if (ev.code === "Space" || ev.key === "Enter") { ev.preventDefault(); press(); } };
  document.addEventListener("keydown", key);
  return () => { cancelAnimationFrame(raf); document.removeEventListener("keydown", key); };
}


// ── 수비 ────────────────────────────
// 드리블 훈련과 같은 원근 화면을 반대로 씀: 공을 가진 공격수가 멀리서 나를 향해 달려옴.
// 어깨가 한쪽으로 기울면(주황 화살표) 그쪽 길로 옮겨 서고, 초록 띠 안에 들어왔을 때 태클.
// 같은 길 + 가운데(진한 띠) 2점 / 같은 길 + 띠 안 1점 / 다른 길·너무 이르거나 늦음 0점. 다섯 번.
const DF_C = 76;                                                  // 태클 판정 기준 깊이 (fy)
function dfBand(y0, y1, cls) {
  const a = drY(y0), b = drY(y1);
  return `<polygon class="${cls}" points="${drX(-0.5, a).toFixed(1)},${a.toFixed(1)} ${drX(2.5, a).toFixed(1)},${a.toFixed(1)} ${drX(2.5, b).toFixed(1)},${b.toFixed(1)} ${drX(-0.5, b).toFixed(1)},${b.toFixed(1)}"/>`;
}
function defendScene(tall = false, good = 11, perfect = 4) {
  const svg = dribbleScene(tall);
  const zone = `<g id="dfZone">${dfBand(DF_C - good, DF_C + good, "df-good")}${dfBand(DF_C - perfect, DF_C + perfect, "df-perfect")}</g>`;
  const props = `<g id="drProps">${drAt(-1.1, -5, coachSVG("ball"))}${drAt(-1.55, -9, ballBag())}${drAt(2.95, -9, drRunner(true, null, "bib"))}${drAt(3.4, -12, drRunner(true, null, "bib"))}
    ${drAt(0.42, -4, drCone())}${drAt(1.58, -4, drCone())}${drAt(3.5, 3, `<rect x="-1" y="-3.2" width="1.2" height="3.2" rx=".4" fill="#4FB3E8"/><rect x=".6" y="-3" width="1.2" height="3" rx=".4" fill="#F05A5A"/>`)}</g>`;
  return svg.replace(/<g id="drProps">[\s\S]*?<\/g>\s*<g id="drCones">/, `${props}<g id="drCones">`).replace('<g id="drBack"></g>', `${zone}<g id="drBack"></g>`)
    .replace(/<g id="drBall"[\s\S]*?<\/g><\/g>/, "");             // 내 공은 없음 (공은 공격수가 가짐)
}
function defend(area, status, ctl, e, done, lv = 1, tall = false) {
  const N = 5;
  const speed = (31 - e * 9) * [1, 1, 1.12, 1.22, 1.32][lv];     // 공격수가 다가오는 속도 (fy/초)
  const good = (9 + e * 4) * (lv >= 4 ? 0.85 : 1), perfect = (3 + e * 1.8) * (lv >= 4 ? 0.85 : 1);
  const fakeP = [0, 0, 0, 0.35, 0.5][lv];                         // LV.3부터 한 번 속이고 들어옴
  area.innerHTML = `<div class="mgd-wrap" id="lanes">${defendScene(tall, good, perfect)}</div>
    <div class="mg-hud"><span class="mg-dots" id="dots">${"<i></i>".repeat(N)}</span><span id="pts" class="num">0점</span></div>`;
  ctl.innerHTML = `<button class="btn mg-dir" data-l aria-label="왼쪽으로">◀</button><button class="btn btn-kit mg-act mg-tackle" data-t>태클!</button><button class="btn mg-dir" data-r aria-label="오른쪽으로">▶</button>`;
  const lanes = area.querySelector("#lanes"), dots = area.querySelectorAll("#dots i"), ptsEl = area.querySelector("#pts");
  const stripesG = area.querySelector("#drStripes"), backG = area.querySelector("#drBack"), frontG = area.querySelector("#drFront"), fxG = area.querySelector("#drFx");
  const meG = area.querySelector("#drMe"), leanG = area.querySelector("#drLean"), legs = area.querySelector("#drLegs"), armsMe = area.querySelector("#drMe .mgd-arms");
  const legL = legs.querySelector(".mgd-legL"), legR = legs.querySelector(".mgd-legR");
  // 서 있는 수비라 잔디는 멈춰 있음
  const NS = 9;
  stripesG.innerHTML = Array.from({ length: NS }, (_, i) => {
    const a = (i / NS) * 120 - 10, b = ((i + 1) / NS) * 120 - 10, ya = drY(a), yb = Math.min(DRB.BOT, drY(b));
    return ya >= DRB.BOT ? "" : `<polygon fill="${i % 2 ? "rgba(255,255,255,.055)" : "rgba(0,0,0,.05)"}" points="${drX(-1, ya).toFixed(1)},${ya.toFixed(1)} ${drX(3, ya).toFixed(1)},${ya.toFixed(1)} ${drX(3, yb).toFixed(1)},${yb.toFixed(1)} ${drX(-1, yb).toFixed(1)},${yb.toFixed(1)}"/>`;
  }).join("");
  const msg = document.createElementNS("http://www.w3.org/2000/svg", "text");
  msg.setAttribute("class", "mg-shmsg"); msg.setAttribute("x", "80"); msg.setAttribute("y", (DRB.HOR + 22).toFixed(1)); msg.setAttribute("text-anchor", "middle");
  fxG.parentNode.appendChild(msg);
  let myLane = 1, px = 80, n = 0, score = 0, atk = null, raf, last = performance.now(), run = 0, tackle = null, wait = 0, shuffle = 0;
  const setLane = k => { const v = Math.max(0, Math.min(2, k)); if (v !== myLane) shuffle = 1; myLane = v; };
  const spawn = () => {
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "mgd-foe df-atk");
    g.innerHTML = `<g class="mgd-foeB">${drRunner(true, null, "bib")}<g class="df-ball" transform="translate(4.2,-1.4)"><ellipse cy="1.4" rx="2" ry=".7" fill="rgba(0,0,0,.45)"/><g class="df-ballB">${BALL(1.8)}</g></g></g>`;
    backG.appendChild(g);
    const feintAt = 30 + Math.random() * 16;
    atk = { el: g, body: g.firstChild, ball: g.querySelector(".df-ball"), ballB: g.querySelector(".df-ballB"), y: -8, lane: 1, vis: 1,
      dir: Math.random() < 0.5 ? -1 : 1, feintAt, fakeAt: Math.random() < fakeP ? feintAt - 15 : null, feinted: false, faked: false, lean: 0, leanT: 0,
      ph: Math.random() * 6, front: false, done: false, out: false };
  };
  const cue = (dir, y, s) => {
    const x = drX(atk.vis, y);
    fxG.insertAdjacentHTML("beforeend", `<g class="df-cue" transform="translate(${(x + dir * 9 * s).toFixed(1)},${(y - 30 * s).toFixed(1)}) scale(${(s * 1.2).toFixed(2)})"><path d="M${-dir * 2} -3 L${dir * 2} 0 L${-dir * 2} 3" /><path d="M${-dir * 5} -3 L${-dir * 1} 0 L${-dir * 5} 3" opacity=".55"/></g>`);
    const c = fxG.lastElementChild; setTimeout(() => c.remove(), 520);
  };
  const say = (t, cls) => { msg.textContent = t; msg.setAttribute("class", `mg-shmsg show ${cls}`); setTimeout(() => msg.setAttribute("class", "mg-shmsg"), 650); };
  const resolve = (pts, text, how) => {
    if (!atk || atk.done) return;
    atk.done = true; score += pts;
    dots[n].className = pts === 2 ? "top" : pts === 1 ? "hit" : "miss";
    n++; ptsEl.textContent = `${score}점`;
    status.innerHTML = `<b class="${pts ? "up" : "down"}">${text}</b>`;
    const y = drY(atk.y);
    if (pts) {
      atk.out = true;                                               // 공을 빼앗음: 공이 내 쪽으로 튀어 옴
      atk.body.setAttribute("transform", `translate(${myLane > atk.lane ? -3 : 3},2) rotate(${atk.dir * 38})`);
      atk.ball.style.transition = "transform .35s cubic-bezier(.2,.8,.3,1)";
      atk.ball.setAttribute("transform", `translate(${(px - drX(atk.vis, y)) / drS(y) * 0.6},${((DR_ME_Y - y) / drS(y)) * 0.55})`);
      burst(fxG, drX(atk.vis, y), y - 4, { n: pts === 2 ? 16 : 10, spread: pts === 2 ? 16 : 11 });
      if (pts === 2) { lanes.classList.remove("shake"); void lanes.offsetWidth; lanes.classList.add("shake"); }
      say(pts === 2 ? "PERFECT" : "WIN", "goal");
    } else {
      say(how === "early" ? "TOO EARLY" : "BEATEN", "save");
      burst(fxG, px, DR_ME_Y - 6, { n: 8, colors: ["#FFFFFF", "#FF3B4E"], spread: 9, size: .9 });
    }
    wait = performance.now() + 950;
  };
  const press = () => {
    if (!atk || atk.done || tackle) return;
    tackle = { t: performance.now(), dir: Math.sign(drX(atk.vis, drY(atk.y)) - px) || 0 };
    if (atk.y < DF_C - good - 8) return resolve(0, "너무 일찍 들어갔다!", "early");
    const diff = Math.abs(atk.y - DF_C), same = myLane === atk.lane;
    if (!same) return resolve(0, "방향을 읽지 못했다…", "side");
    resolve(diff <= perfect ? 2 : diff <= good ? 1 : 0, diff <= perfect ? "완벽한 태클!" : diff <= good ? "공을 빼냈다" : atk.y < DF_C ? "조금 일렀다…" : "한 발 늦었다…", "time");
  };
  ctl.querySelector("[data-l]").addEventListener("pointerdown", () => setLane(myLane - 1));
  ctl.querySelector("[data-r]").addEventListener("pointerdown", () => setLane(myLane + 1));
  ctl.querySelector("[data-t]").addEventListener("pointerdown", e2 => { e2.preventDefault(); press(); });
  const key = ev => {
    if (ev.key === "ArrowLeft") setLane(myLane - 1);
    else if (ev.key === "ArrowRight") setLane(myLane + 1);
    else if (ev.code === "Space" || ev.key === "Enter") { ev.preventDefault(); press(); }
  };
  document.addEventListener("keydown", key);
  spawn();
  const loop = now => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (atk) {
      if (!atk.out) atk.y += speed * dt * (atk.done ? 1.15 : 1);
      // 속임 동작 → 진짜 방향 전환
      if (atk.fakeAt != null && !atk.faked && atk.y >= atk.fakeAt) { atk.faked = true; atk.lean = -atk.dir; atk.leanT = now; cue(-atk.dir, drY(atk.y), drS(drY(atk.y))); }
      if (!atk.feinted && atk.y >= atk.feintAt) { atk.feinted = true; atk.lane = 1 + atk.dir; atk.lean = atk.dir; atk.leanT = now; cue(atk.dir, drY(atk.y), drS(drY(atk.y))); }
      atk.vis += (atk.lane - atk.vis) * (1 - Math.exp(-dt * 8));
      const y = drY(atk.y), s = drS(y);
      if (!atk.front && atk.y > DRB.ME) { atk.front = true; frontG.appendChild(atk.el); }
      atk.el.setAttribute("transform", `translate(${drX(atk.vis, y).toFixed(2)},${y.toFixed(2)}) scale(${(s * 1.05).toFixed(3)})`);
      if (!atk.done) {
        const lean = now - atk.leanT < 380 ? atk.lean * 16 * Math.sin((now - atk.leanT) / 380 * Math.PI) : 0;
        atk.body.setAttribute("transform", `rotate(${lean.toFixed(1)})`);
        const sw = Math.sin(now / 75 + atk.ph) * 26, lg = atk.body.querySelector(".mgd-legs"), am = atk.body.querySelector(".mgd-arms");
        if (lg) { lg.children[0].setAttribute("transform", `rotate(${sw.toFixed(1)} -2 -8)`); lg.children[1].setAttribute("transform", `rotate(${(-sw).toFixed(1)} 2 -8)`); }
        if (am) { am.children[0].setAttribute("transform", `rotate(${(-sw * 0.9).toFixed(1)} -5.6 -20)`); am.children[1].setAttribute("transform", `rotate(${(sw * 0.9).toFixed(1)} 5.6 -20)`); }
        const tch = Math.abs(Math.sin(now / 150 + atk.ph));
        atk.ball.setAttribute("transform", `translate(${(4.2 + Math.sin(now / 150) * 1).toFixed(2)},${(-1.4 - tch * 1.6).toFixed(2)})`);
        atk.ballB.setAttribute("transform", `rotate(${(now / 3 % 360).toFixed(0)})`);
      }
      if (!atk.done && atk.y > DF_C + good + 5) resolve(0, "뚫렸다! 태클 타이밍을 놓쳤다", "late");
      if (atk.done && now > wait) {
        atk.el.remove(); atk = null; tackle = null;
        if (n >= N) { cancelAnimationFrame(raf); document.removeEventListener("keydown", key); return done(score >= 8 ? "S" : score >= 6 ? "A" : score >= 3 ? "B" : "C"); }
        spawn(); status.textContent = "";
      }
    }
    // 나: 옆걸음(사이드 스텝), 태클하면 몸을 던짐
    const tx = drX(myLane, DR_ME_Y), vx = tx - px;
    px += vx * (1 - Math.exp(-dt * 16));
    shuffle = Math.max(0, shuffle - dt * 3);
    run += dt * (6 + shuffle * 14);
    const sw = Math.sin(run) * (8 + shuffle * 18);
    legL.setAttribute("transform", `rotate(${sw.toFixed(1)} -2 -8)`); legR.setAttribute("transform", `rotate(${(-sw).toFixed(1)} 2 -8)`);
    if (armsMe) { armsMe.children[0].setAttribute("transform", `rotate(${(-40 - sw * 0.4).toFixed(1)} -5.6 -20)`); armsMe.children[1].setAttribute("transform", `rotate(${(40 + sw * 0.4).toFixed(1)} 5.6 -20)`); }
    let lean = Math.max(-12, Math.min(12, vx * 0.4)), dy = Math.abs(Math.sin(run)) * 0.5, dx = 0;
    if (tackle) {
      const u = Math.min(1, (now - tackle.t) / 260);
      lean = (tackle.dir || 1) * 55 * Math.sin(u * Math.PI / 2); dy = -4 * u; dx = (tackle.dir || 0) * 4 * u;
    }
    meG.setAttribute("transform", `translate(${(px + dx).toFixed(2)},${(DR_ME_Y + dy - 0.5).toFixed(2)})`);
    leanG.setAttribute("transform", `rotate(${lean.toFixed(1)})`);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); document.removeEventListener("keydown", key); };
}

// ── 스프린트 ─────────────────────────
// 야간 육상 트랙을 옆에서 본 40m 달리기. 왼발·오른발 버튼을 번갈아 눌러 달림 (같은 발을 두 번 누르면 스텝이 꼬여 느려짐).
// 옆 레인 두 명(흰 유니폼)은 정해진 기록으로 달림. 내 기록이 기준 시간 T 대비 0.93배 이하 S / 1.0배 A / 1.15배 B / 그보다 느리면 C.
const SP_M = 40, SP_PX = 6;                                       // 거리(m), 1m = 6
const SP_LANES = [{ y: 67, k: 0.56 }, { y: 80.5, k: 0.62 }, { y: 94, k: 0.68 }];   // 위(먼 레인)부터. 나는 가운데
function spPose(ph) {
  const dir = a => [Math.sin(a * Math.PI / 180), Math.cos(a * Math.PI / 180)];
  const add = (p, v, l) => [p[0] + v[0] * l, p[1] + v[1] * l];
  const bob = -Math.abs(Math.sin(ph)) * 1.1;
  const H = [0, -13.2 + bob], S = [2.6, -23 + bob], head = [4.9, -26.4 + bob];
  const leg = p => {
    const th = 40 * Math.sin(p), kb = 18 + 62 * (0.5 + 0.5 * Math.sin(p + 1.9));
    const K = add(H, dir(th), 7.2), F = add(K, dir(th - kb), 7);
    return { K, F, toe: add(F, dir(th - kb + 90), 2.6) };
  };
  const arm = p => {
    const ua = -34 * Math.sin(p), E = add(S, dir(ua), 5.4), Hd = add(E, dir(ua + 82), 4.6);
    return { E, Hd };
  };
  return { H, S, head, legA: leg(ph), legB: leg(ph + Math.PI), armA: arm(ph + Math.PI), armB: arm(ph) };
}
function spRunnerSVG(id, kind) {
  // kind: "me" 주황 훈련복 / "bib"·"bib2" 주황 훈련복 위에 노랑·초록 조끼를 입은 동료
  const us = kind === "me" || kind === true, bib = kind === "bib2" ? "url(#mgBib2)" : "url(#mgBib)";
  const shirt = us ? "url(#mgShirtO)" : bib, edge = us ? "#B4430B" : kind === "bib2" ? "#1E8A55" : "#9EA514";
  return `<g id="${id}">
    <ellipse class="sp-sh" cx="1" cy=".6" rx="7" ry="1.4" fill="${pal().shadow}"/>
    <path class="sp-armB" fill="#C9520F"/><path class="sp-foreB" fill="#C98C66"/>
    <path class="sp-thighB" fill="#1A2470"/><path class="sp-shinB" fill="#C98C66"/><path class="sp-sockB" fill="#E8641A" opacity=".85"/><path class="sp-shoeB" fill="#0E0F14"/>
    <path class="sp-torso" fill="${shirt}" stroke="${edge}" stroke-width=".3"/>
    <path class="sp-shorts" fill="url(#mgNavy)"/>
    <path class="sp-thighA" fill="url(#mgNavy)"/><path class="sp-shinA" fill="url(#mgSkin)"/><path class="sp-sockA" fill="#FF6B1A"/><path class="sp-shoeA" fill="#111"/>
    <path class="sp-armA" fill="#F06318"/><path class="sp-foreA" fill="url(#mgSkin)"/>
    <circle class="sp-head" r="3.3" fill="url(#mgSkin)"/><path class="sp-hair" fill="#17171C"/>
    <ellipse class="sp-ear" rx=".6" ry=".85" fill="#D99E76"/><circle class="sp-eye" r=".38" fill="#1D1712"/><path class="sp-brow" stroke="#22160F" stroke-width=".4" stroke-linecap="round" fill="none"/><path class="sp-nose" fill="#E2AE86"/>
    ${us ? `<text class="sp-tag" text-anchor="middle">나</text>` : ""}
  </g>`;
}
function spDraw(g, ph) {
  const p = spPose(ph), q = s => g.querySelector(s);
  const legD = (L, pre) => {
    q(`.sp-thigh${pre}`).setAttribute("d", limb(p.H, L.K, 4.4, 3.4, 0.9));
    q(`.sp-shin${pre}`).setAttribute("d", limb(L.K, L.F, 3.2, 2.1, 0.8));
    const sk = [L.K[0] + (L.F[0] - L.K[0]) * 0.62, L.K[1] + (L.F[1] - L.K[1]) * 0.62];
    q(`.sp-sock${pre}`).setAttribute("d", limb(sk, L.F, 2.6, 2.2, 0));
    q(`.sp-shoe${pre}`).setAttribute("d", limb([L.F[0] - 0.6, L.F[1]], L.toe, 2.4, 1.6, 0.2));
  };
  legD(p.legB, "B"); legD(p.legA, "A");
  q(".sp-armB").setAttribute("d", limb(p.S, p.armB.E, 2.6, 2.1, 0.5)); q(".sp-foreB").setAttribute("d", limb(p.armB.E, p.armB.Hd, 2, 1.6, 0.3));
  q(".sp-armA").setAttribute("d", limb(p.S, p.armA.E, 2.8, 2.2, 0.6)); q(".sp-foreA").setAttribute("d", limb(p.armA.E, p.armA.Hd, 2.1, 1.7, 0.3));
  q(".sp-torso").setAttribute("d", limb(p.S, p.H, 6.2, 5.2, 0.8));
  q(".sp-shorts").setAttribute("d", limb([p.H[0] + 0.3, p.H[1] - 1.4], [p.H[0] + 0.3, p.H[1] + 1.8], 5.6, 5.2, 0.2));
  const h = q(".sp-head"); h.setAttribute("cx", p.head[0].toFixed(2)); h.setAttribute("cy", p.head[1].toFixed(2));
  const [hx, hy] = p.head;
  q(".sp-hair").setAttribute("d", `M${hx - 3.4} ${hy - 0.6} Q${hx - 3.2} ${hy - 4} ${hx + 0.2} ${hy - 3.8} Q${hx + 3.2} ${hy - 3.6} ${hx + 3.1} ${hy - 1.2} Q${hx + 0.6} ${hy - 2.4} ${hx - 1.4} ${hy - 1.6} Q${hx - 2.6} ${hy - 0.4} ${hx - 3.4} ${hy - 0.6} Z`);
  const at = (c, x, y) => { const e = q(c); e.setAttribute("cx", (hx + x).toFixed(2)); e.setAttribute("cy", (hy + y).toFixed(2)); };
  at(".sp-ear", -.5, .3); at(".sp-eye", 1.8, -.3);
  q(".sp-brow").setAttribute("d", `M${(hx + 1.2).toFixed(2)} ${(hy - 1.1).toFixed(2)} L${(hx + 2.5).toFixed(2)} ${(hy - 1).toFixed(2)}`);
  q(".sp-nose").setAttribute("d", `M${(hx + 3.1).toFixed(2)} ${(hy - .2).toFixed(2)} L${(hx + 3.9).toFixed(2)} ${(hy + .9).toFixed(2)} L${(hx + 3).toFixed(2)} ${(hy + 1.1).toFixed(2)} Z`);
  const tag = q(".sp-tag"); if (tag) { tag.setAttribute("x", hx.toFixed(1)); tag.setAttribute("y", (hy - 5.6).toFixed(1)); }
}
function sprintScene(tall = false) {
  const top = tall ? -24 : 0, P = pal(), fx = SP_M * SP_PX;
  // 잔디 깎은 줄무늬(5m마다)·거리 표시·접시콘 줄은 달리는 쪽(world)과 같이 움직임
  let world = "";
  for (let m = -15; m <= SP_M + 25; m += 5) {
    const x = m * SP_PX;
    world += `<path d="M${x} 42 h${5 * SP_PX} l-5.4 54 h${-5 * SP_PX} Z" fill="${(m / 5) % 2 ? "rgba(255,255,255,.055)" : "rgba(0,0,0,.045)"}"/>`;
  }
  for (let m = 0; m <= SP_M + 10; m += 5) {
    const x = m * SP_PX;
    if (m % 10 === 0 && m <= SP_M && m > 0) world += `<text x="${x - 1.2}" y="54.4" text-anchor="middle" class="sp-mark">${m}m</text>`;
    [[56, .5], [69.5, .56], [83, .62]].forEach(([y, k], r) => {
      world += `<g transform="translate(${(x - (y - 56) * 0.1).toFixed(1)},${y}) scale(${k})">${discCone(r === 1 ? "#FFB020" : "#FF7A1F")}</g>`;
    });
  }
  // 출발선·도착선 (석회 선), 큰 콘, 도착선 뒤 스톱워치 든 코치, 출발선 옆 공 주머니·물병
  const chalk = x => `<path d="M${x} 56 L${x - 4} 96" stroke="rgba(255,255,255,.85)" stroke-width=".7"/>`;
  world += chalk(0) + `<g transform="translate(0,56) scale(.5)">${drCone()}</g><g transform="translate(-3.6,95) scale(.68)">${drCone()}</g>`;
  world += `<g id="spTape">${chalk(fx)}</g><g transform="translate(${fx},56) scale(.5)">${drCone()}</g><g transform="translate(${fx - 3.6},95) scale(.68)">${drCone()}</g>`;
  world += `<g transform="translate(${fx + 9},53.6) scale(.5)">${coachSVG("watch")}</g>`;
  world += `<g transform="translate(-22,53.6) scale(.5)">${ballBag()}</g><g transform="translate(-13,53.8) scale(.5)"><rect x="-1" y="-3.2" width="1.2" height="3.2" rx=".4" fill="#4FB3E8"/><rect x=".6" y="-3" width="1.2" height="3" rx=".4" fill="#F05A5A"/></g>`;
  return `<svg viewBox="${tall ? "16 -24 128 120" : "0 0 160 96"}" class="mg-svg mgs sch-${TOD}">
    <defs>${COMMON_DEFS}${STADIUM_DEFS}${SCHOOL_DEFS()}
      <radialGradient id="spVig" cx=".5" cy=".55" r=".75"><stop offset=".55" stop-color="rgba(0,0,0,0)"/><stop offset="1" stop-color="rgba(0,0,0,${P.vig})"/></radialGradient>
    </defs>
    ${schoolBackdrop(0, 160, top, 42)}
    <rect x="0" y="42" width="160" height="54" fill="url(#schGrass)"/><rect x="0" y="42" width="160" height="54" fill="url(#schTurf)"/>
    <rect x="0" y="42" width="160" height="7" fill="url(#schHaze)"/>
    <ellipse cx="70" cy="78" rx="85" ry="24" fill="url(#schPool)"/>
    <g stroke="${P.line}" stroke-width=".4" opacity=".55"><path d="M0 56 H160"/><path d="M0 69.5 H160" stroke-dasharray="2 2.6"/><path d="M0 83 H160" stroke-dasharray="2 2.6"/></g>
    <g id="spWorld">${world}</g>
    <g id="spSpeed"></g>
    <g transform="translate(0,${SP_LANES[0].y}) scale(${SP_LANES[0].k})"><g id="spR1">${spRunnerSVG("spR1b", "bib")}</g></g>
    <g transform="translate(0,${SP_LANES[1].y}) scale(${SP_LANES[1].k})"><g id="spMe">${spRunnerSVG("spMeb", "me")}</g></g>
    <g transform="translate(0,${SP_LANES[2].y}) scale(${SP_LANES[2].k})"><g id="spR2">${spRunnerSVG("spR2b", "bib2")}</g></g>
    <g id="spFx"></g>
    <text id="spCount" x="80" y="${tall ? 24 : 40}" text-anchor="middle" class="sp-count"></text>
    <rect y="${top}" width="160" height="${96 - top}" fill="url(#spVig)" pointer-events="none"/>
  </svg>
  <div class="mg-hud"><span class="mg-timer sp-speed"><i id="spBar"></i></span><span id="spTime" class="num">0.00초</span></div>`;
}
// 조작: 버튼 하나. ① GO 신호에 맞춰 누르면 출발(반응 속도) ② 누르고 있으면 힘이 오르고, 떼면 내려감
// 힘 게이지를 초록 칸에 두면 최고 속도. 모자라면 느리고, 빨간 칸까지 올리면 다리가 풀려 잠깐 크게 느려짐
// 능력치(스피드)가 높을수록 초록 칸이 넓고 최고 속도도 빠름. 등급은 '이 선수가 낼 수 있는 가장 좋은 기록' 대비로 매김
const SP_RED = 0.96, SP_TAU_UP = 0.55, SP_TAU_DN = 0.4;
function spParams(e, lv) {
  const half = (0.09 + e * 0.07) * [1, 1, 0.95, 0.88, 0.8][lv];
  return { c: 0.66, lo: 0.66 - half, hi: 0.66 + half, vmax: 8.2 + e * 1.6, rise: 0.6 * [1, 1, 1.06, 1.12, 1.18][lv], fall: 0.55 * [1, 1, 1.06, 1.12, 1.18][lv] };
}
const spFactor = (g, P) => g < P.lo ? 0.5 + 0.5 * g / P.lo : g <= P.hi ? 1 : 0.9;
// 가장 잘 달렸을 때의 기록 (반응 0.2초, 게이지를 곧장 초록 칸 가운데에 맞춰 유지)
function spIdeal(P) {
  let t = 0.2, g = 0, v = 0, x = 0; const dt = 1 / 240;
  while (x < SP_M && t < 30) {
    g = Math.min(P.c, g + P.rise * dt);
    const vt = P.vmax * spFactor(g, P);
    v += (vt - v) * dt / (vt > v ? SP_TAU_UP : SP_TAU_DN);
    x += v * dt; t += dt;
  }
  return t;
}
function sprint(area, status, ctl, e, done, lv = 1, tall = false) {
  const P = spParams(e, lv), T0 = spIdeal(P);
  const CUT = { S: [0, 1.035, 1.035, 1.03, 1.025][lv], A: 1.1, B: 1.26 };   // 기준 기록 대비 (모의 실험으로 맞춤)
  area.innerHTML = sprintScene(tall);
  // 힘 게이지: 초록 칸(최고 속도)과 빨간 칸(다리 풀림)
  area.querySelector(".sp-speed")?.remove();                       // 장면 안의 속도 막대 대신, 버튼 바로 위에 힘 게이지
  ctl.innerHTML = `<div class="sp-ctl"><div class="sp-gauge-row"><span class="sp-glabel">힘</span><span class="sp-gauge"><i class="z" style="left:${(P.lo * 100).toFixed(1)}%;width:${((P.hi - P.lo) * 100).toFixed(1)}%"></i><i class="r" style="left:${SP_RED * 100}%"></i><b id="spNeedle"></b></span></div>
    <button class="btn btn-kit btn-wide mg-act sp-hold" data-run>출발 준비…</button></div>`;
  const hud = ctl.querySelector(".sp-gauge");
  const btn = ctl.querySelector("[data-run]"), needle = ctl.querySelector("#spNeedle");
  let needleW = 0; const reW = () => { needleW = 0; }; addEventListener("resize", reW);
  const world = area.querySelector("#spWorld"), tape = area.querySelector("#spTape"), fxG = area.querySelector("#spFx"), speedG = area.querySelector("#spSpeed");
  const me = area.querySelector("#spMe"), meB = area.querySelector("#spMeb"), r1 = area.querySelector("#spR1"), r1B = area.querySelector("#spR1b"), r2 = area.querySelector("#spR2"), r2B = area.querySelector("#spR2b");
  const count = area.querySelector("#spCount"), timeEl = area.querySelector("#spTime");
  speedG.innerHTML = Array.from({ length: 7 }, () => `<line class="mg-speed"/>`).join("");
  const slines = [...speedG.children];
  const TAU = 0.62;
  const vFor = tf => SP_M / (tf - TAU * (1 - Math.exp(-tf / TAU)));
  const rivals = [{ g: r1, b: r1B, tf: T0 * 1.05, k: SP_LANES[0].k }, { g: r2, b: r2B, tf: T0 * 1.15, k: SP_LANES[2].k }].map(r => ({ ...r, v: vFor(r.tf) }));
  const rPos = (r, t) => Math.min(SP_M + 6, r.v * (t - TAU * (1 - Math.exp(-t / TAU))));
  const t0 = performance.now(), goAt = 1.3 + Math.random() * 0.9;   // "준비" 뒤 호루라기까지 걸리는 시간은 매번 다름
  let goT = 0, started = false, falseStart = 0, holding = false, g = 0, pos = 0, v = 0, cramp = 0, raf, last = t0, finishT = null, ended = false, ph = Math.random() * 6;
  const say = (html) => { status.innerHTML = html; };
  const press = () => {
    if (ended) return;
    holding = true; btn.classList.add("on");
    const k = (performance.now() - t0) / 1000;
    if (!goT) {                                          // GO 전에 누름: 부정 출발
      if (k > 0.7 && !falseStart) { falseStart = 0.3; say(`<b class="down">부정 출발! +0.3초</b>`); }
      return;
    }
    if (!started) { started = true; const rt = (performance.now() - goT) / 1000; say(`<b class="${rt < 0.25 ? "up" : ""}">반응 ${rt.toFixed(2)}초${rt < 0.2 ? " · 번개 출발!" : ""}</b>`); }
  };
  const release = () => { holding = false; btn.classList.remove("on"); };
  btn.addEventListener("pointerdown", ev => { ev.preventDefault(); press(); });
  ["pointerup", "pointercancel", "pointerleave"].forEach(n => btn.addEventListener(n, release));
  btn.addEventListener("contextmenu", ev => ev.preventDefault());
  const kd = ev => { if ((ev.code === "Space" || ev.key === "Enter") && !ev.repeat) { ev.preventDefault(); press(); } };
  const ku = ev => { if (ev.code === "Space" || ev.key === "Enter") { ev.preventDefault(); release(); } };
  document.addEventListener("keydown", kd); document.addEventListener("keyup", ku);
  const cleanup = () => { document.removeEventListener("keydown", kd); document.removeEventListener("keyup", ku); };
  const finish = () => {
    if (ended) return; ended = true; cleanup(); release();
    const t = finishT;
    const rank = t == null ? 3 : 1 + rivals.filter(r => r.tf < t).length;
    say(`<b class="${rank === 1 ? "up" : ""}">${t != null ? `${t.toFixed(2)}초 · ${rank}위` : "시간 초과"}</b>`);
    setTimeout(() => done(t == null ? "C" : t <= T0 * CUT.S ? "S" : t <= T0 * CUT.A ? "A" : t <= T0 * CUT.B ? "B" : "C"), 900);
  };
  const loop = now => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const k = (now - t0) / 1000;
    if (!goT) {
      const txt = k < 0.7 ? "준비" : k < goAt ? "…" : "삑!";
      if (count.textContent !== txt) { count.textContent = txt; count.setAttribute("class", `sp-count show ${txt === "삑!" ? "go" : ""}`); }
      if (k >= goAt) { goT = now; sfx.play("kickoff"); btn.textContent = "누르고 있으면 힘을 낸다"; setTimeout(() => count.setAttribute("class", "sp-count"), 500); if (holding) press(); }
    }
    const t = goT ? (now - goT) / 1000 + falseStart : 0;
    if (goT && !started && t - falseStart > 1) { started = true; say(`<b class="down">출발이 늦었다…</b>`); }
    if (started && finishT == null) {
      const wob = 1 + 0.2 * Math.sin(k * 5.3 + ph) + 0.08 * Math.sin(k * 11.7);       // 힘이 일정하게 오르지 않음
      const late = pos > SP_M * 0.55 ? 1.22 : 1;                                       // 막판엔 다리가 무거워 조절이 어려움
      if (cramp > 0) { cramp -= dt; g = Math.max(0.35, g - P.fall * dt); }
      else if (holding) g = Math.min(1, g + P.rise * wob * late * dt);
      else g = Math.max(0, g - P.fall * dt);
      if (g >= SP_RED && cramp <= 0) { cramp = 0.6; say(`<b class="down">다리가 풀렸다!</b>`); }
      const vt = P.vmax * (cramp > 0 ? 0.55 : spFactor(g, P));
      v += (vt - v) * dt / (vt > v ? SP_TAU_UP : SP_TAU_DN);
      pos += v * dt;
      if (pos >= SP_M) {
        finishT = t - (pos - SP_M) / Math.max(0.1, v);
        tape.setAttribute("class", "broken");
        burst(fxG, tall ? 78 : 60, SP_LANES[1].y - 10, { n: 16, spread: 16 });
        setTimeout(finish, 700);
      }
      if (t > T0 * 2) { finishT = null; finish(); }
    } else if (finishT != null) { v *= 1 - dt * 1.5; pos += v * dt; }
    if (goT && finishT == null) timeEl.textContent = `${t.toFixed(2)}초`;
    else if (finishT != null) timeEl.textContent = `${finishT.toFixed(2)}초`;
    // 게이지 표시
    needle.style.transform = `translateX(${(g * (needleW ||= needle.parentElement.clientWidth)).toFixed(1)}px)`;   // left 대신 옮기기(폭은 한 번만 잼)
    hud.classList.toggle("hot", g >= P.lo && g <= P.hi);
    hud.classList.toggle("over", g > P.hi || cramp > 0);
    const cam = Math.max(0, pos * SP_PX - (tall ? 56 : 52)) - (tall ? 22 : 8);
    world.setAttribute("transform", `translate(${(-cam).toFixed(2)},0)`);
    me.setAttribute("transform", `translate(${((pos * SP_PX - cam) / SP_LANES[1].k).toFixed(2)},0) rotate(${(cramp > 0 ? -8 : 0)})`);
    spDraw(meB, pos * 2.05);
    rivals.forEach(r => {
      const p = goT ? rPos(r, (now - goT) / 1000) : 0;
      r.g.setAttribute("transform", `translate(${((p * SP_PX - cam) / r.k).toFixed(2)},0)`);
      spDraw(r.b, p * 2.05);
    });
    const sp = v / P.vmax;
    slines.forEach((ln, i) => {
      const y = 50 + i * 6.5, len = 6 + sp * 22, x = 160 - ((now / (3 + i) + i * 37) % 200);
      ln.setAttribute("x1", x.toFixed(1)); ln.setAttribute("x2", (x + len).toFixed(1)); ln.setAttribute("y1", y); ln.setAttribute("y2", y);
      ln.setAttribute("stroke-width", (sp * 0.6).toFixed(2)); ln.style.opacity = (sp * 0.8).toFixed(2);
    });
    if (!ended || finishT != null) raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => { ended = true; cancelAnimationFrame(raf); cleanup(); removeEventListener("resize", reW); };
}

// ── 스프린트 3D ─────────────────────
// 등 뒤에서 따라가는 카메라. 기록·힘 게이지·부정 출발·다리 풀림 규칙은 2D(sprint)와 같음.
// 트랙(출발선·거리 선·도착선·옆 콘·코치)은 바닥 위 한 덩어리(d3world)라서 transform 하나로 같이 다가옴
const SP3 = { M: 96, ME: 430, H: 118 };                           // 1m = 96px(바닥 위), 내 자리(멀리 둬서 작게), 선수 키
function sp3World() {
  const at = m => D3.LEN - (SP3.ME + m * SP3.M);                   // 그 거리(m)의 바닥 위 세로 위치 (출발 때 기준)
  let w = "";
  w += `<i class="sp3line" data-m="0" style="top:${at(0)}px"></i>`;
  for (let m = 10; m < SP_M; m += 10) w += `<i class="sp3line dash" data-m="${m}" style="top:${at(m)}px"></i><b class="sp3mk" data-m="${m}" style="top:${at(m) - 110}px">${m}m</b>`;
  w += `<i class="sp3line fin" id="sp3fin" data-m="${SP_M}" style="top:${at(SP_M)}px"></i><i class="sp3tape" id="sp3tape" data-m="${SP_M}" style="top:${at(SP_M)}px"></i>`;
  for (let m = -5; m <= SP_M + 15; m += 5) for (const sx of [-1, 1]) w += `<i class="dc${sx > 0 ? " b" : ""}" data-m="${m}" style="left:calc(50% ${sx < 0 ? "-" : "+"} 222px);top:${at(m)}px"></i>`;
  const bb = (cls, m, x, inner, h, vb) => `<div class="d3ob sp3ob ${cls}" data-m="${m}" style="--x:${x}px;top:${at(m)}px"><svg viewBox="${vb}" height="${h}">${inner}</svg></div>`;
  w += bb("", SP_M + 3, 300, coachSVG("watch"), 175, "-8 -31 20 32") + bb("", 0, -250, drCone(), 64, "-5 -12 10 13") + bb("", 0, 250, drCone(), 64, "-5 -12 10 13")
     + bb("", SP_M, -250, drCone(), 64, "-5 -12 10 13") + bb("", SP_M, 250, drCone(), 64, "-5 -12 10 13") + bb("", -1.5, -330, ballBag(), 50, "-5 -9 10 10");
  return `<div class="d3world" id="sp3world">${w}</div>`;
}
// 사파리는 3D 덩어리 안에 아주 멀리 있는 것까지 들어 있으면 원근을 포기하고 평평하게 그림(실기기 확인).
// 그래서 바닥 안(화면 가까이)에 있는 것만 보이게 함. run: 지금까지 당겨 온 거리(px)
function sp3Cull(world, run) {
  const items = world._items ||= [...world.querySelectorAll("[data-m]")].map(el => ({ el, m: +el.dataset.m, on: true }));
  for (const it of items) {
    const d = SP3.ME + it.m * SP3.M - run, on = d > -260 && d < D3.LEN - 150;
    if (on !== it.on) { it.on = on; it.el.style.display = on ? "" : "none"; }
  }
}
function sprint3dPreview(area, tall, bad) {
  area.innerHTML = dr3dScene(tall, sp3World(), false);
  const st = area.querySelector(".d3st"), box = area.querySelector("#d3obs");
  sp3Cull(area.querySelector("#sp3world"), 0);
  d3Watch(st); d3Check(st, bad);
  requestAnimationFrame(() => { [["", 0], ["bib", -1], ["bib2", 1]].forEach(([k, l]) => { const e = d3Make(box, "me", l * D3.LANE, SP3.ME); e.innerHTML = sp3Runner(k); e._w = 0; d3Place(e, l * D3.LANE, SP3.ME); e.classList.add("d3still"); }); });
}
const sp3Runner = kit => `<svg viewBox="-8 -30 16 31" height="${SP3.H}"><g class="d3bob">${drRunner(false, "", kit)}</g></svg>`;
function sprint3d(area, status, ctl, e, done, lv = 1, tall = false) {
  const P = spParams(e, lv), T0 = spIdeal(P);
  const CUT = { S: [0, 1.035, 1.035, 1.03, 1.025][lv], A: 1.1, B: 1.26 };
  area.innerHTML = dr3dScene(tall, sp3World(), false) + `<div class="sp3count" id="sp3count"></div><div class="mg-hud"><span></span><span id="spTime" class="num">0.00초</span></div>`;
  ctl.innerHTML = `<div class="sp-ctl"><div class="sp-gauge-row"><span class="sp-glabel">힘</span><span class="sp-gauge"><i class="z" style="left:${(P.lo * 100).toFixed(1)}%;width:${((P.hi - P.lo) * 100).toFixed(1)}%"></i><i class="r" style="left:${SP_RED * 100}%"></i><b id="spNeedle"></b></span></div>
    <button class="btn btn-kit btn-wide mg-act sp-hold" data-run>출발 준비…</button></div>`;
  const hud = ctl.querySelector(".sp-gauge"), btn = ctl.querySelector("[data-run]"), needle = ctl.querySelector("#spNeedle");
  let needleW = 0; const reW = () => { needleW = 0; }; addEventListener("resize", reW);
  const st = area.querySelector(".d3st"), box = area.querySelector("#d3obs"), tile = area.querySelector("#d3tile"), cam = area.querySelector("#d3cam"),
    world = area.querySelector("#sp3world"), tape = area.querySelector("#sp3tape"), count = area.querySelector("#sp3count"), timeEl = area.querySelector("#spTime"),
    spd = area.querySelector("#d3spd"), shk = area.querySelector("#d3shk");
  const ro = d3Watch(st);
  sp3Cull(world, 0);
  const mk = (kit, l) => { const el = d3Make(box, "me", l * D3.LANE, SP3.ME); el.innerHTML = sp3Runner(kit); el._w = 0; d3Place(el, l * D3.LANE, SP3.ME); return el; };
  const meEl = mk("", 0); meEl.style.zIndex = 5;
  const TAU = 0.62;
  const vFor = tf => SP_M / (tf - TAU * (1 - Math.exp(-tf / TAU)));
  const rivals = [{ el: mk("bib", -1), l: -1, tf: T0 * 1.05 }, { el: mk("bib2", 1), l: 1, tf: T0 * 1.15 }].map(r => ({ ...r, v: vFor(r.tf), lt: 0 }));
  const rPos = (r, t) => Math.min(SP_M + 6, r.v * (t - TAU * (1 - Math.exp(-t / TAU))));
  [meEl, ...rivals.map(r => r.el)].forEach(el => el.classList.add("d3still"));
  const legT = (el, sp) => { const v = Math.max(.12, .4 - sp * .28).toFixed(2); if (el._lt !== v) { el._lt = v; el.style.setProperty("--lt", v + "s"); } };
  const t0 = performance.now(), goAt = 1.3 + Math.random() * 0.9;
  let goT = 0, started = false, falseStart = 0, holding = false, g = 0, pos = 0, v = 0, cramp = 0, raf, last = t0, finishT = null, ended = false, ph = Math.random() * 6, cz = 0;
  const say = html => { status.innerHTML = html; };
  const showCount = (txt, go) => { count.textContent = txt; count.className = `sp3count show${go ? " go" : ""}`; };
  const press = () => {
    if (ended) return;
    holding = true; btn.classList.add("on");
    const k = (performance.now() - t0) / 1000;
    if (!goT) { if (k > 0.7 && !falseStart) { falseStart = 0.3; say(`<b class="down">부정 출발! +0.3초</b>`); } return; }
    if (!started) { started = true; meEl.classList.remove("d3still"); const rt = (performance.now() - goT) / 1000; say(`<b class="${rt < 0.25 ? "up" : ""}">반응 ${rt.toFixed(2)}초${rt < 0.2 ? " · 번개 출발!" : ""}</b>`); }
  };
  const release = () => { holding = false; btn.classList.remove("on"); };
  btn.addEventListener("pointerdown", ev => { ev.preventDefault(); press(); });
  ["pointerup", "pointercancel", "pointerleave"].forEach(n => btn.addEventListener(n, release));
  btn.addEventListener("contextmenu", ev => ev.preventDefault());
  const kd = ev => { if ((ev.code === "Space" || ev.key === "Enter") && !ev.repeat) { ev.preventDefault(); press(); } };
  const ku = ev => { if (ev.code === "Space" || ev.key === "Enter") { ev.preventDefault(); release(); } };
  document.addEventListener("keydown", kd); document.addEventListener("keyup", ku);
  const cleanup = () => { document.removeEventListener("keydown", kd); document.removeEventListener("keyup", ku); };
  const finish = () => {
    if (ended) return; ended = true; cleanup(); release();
    const t = finishT, rank = t == null ? 3 : 1 + rivals.filter(r => r.tf < t).length;
    say(`<b class="${rank === 1 ? "up" : ""}">${t != null ? `${t.toFixed(2)}초 · ${rank}위` : "시간 초과"}</b>`);
    st.classList.add("d3stop");
    setTimeout(() => done(t == null ? "C" : t <= T0 * CUT.S ? "S" : t <= T0 * CUT.A ? "A" : t <= T0 * CUT.B ? "B" : "C"), 900);
  };
  const meter = d3Meter();
  const loop = now => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const k = (now - t0) / 1000;
    meter(now);
    if (!goT) {
      const txt = k < 0.7 ? "준비" : k < goAt ? "…" : "";
      if (txt && count.textContent !== txt) showCount(txt, false);
      if (k >= goAt) {
        goT = now; sfx.play("kickoff"); btn.textContent = "누르고 있으면 힘을 낸다"; showCount("삑!", true); setTimeout(() => { count.className = "sp3count"; }, 500);
        rivals.forEach(r => r.el.classList.remove("d3still")); if (holding) press();
      }
    }
    const t = goT ? (now - goT) / 1000 + falseStart : 0;
    if (goT && !started && t - falseStart > 1) { started = true; meEl.classList.remove("d3still"); say(`<b class="down">출발이 늦었다…</b>`); }
    if (started && finishT == null) {
      const wob = 1 + 0.2 * Math.sin(k * 5.3 + ph) + 0.08 * Math.sin(k * 11.7);
      const late = pos > SP_M * 0.55 ? 1.22 : 1;
      if (cramp > 0) { cramp -= dt; g = Math.max(0.35, g - P.fall * dt); }
      else if (holding) g = Math.min(1, g + P.rise * wob * late * dt);
      else g = Math.max(0, g - P.fall * dt);
      if (g >= SP_RED && cramp <= 0) { cramp = 0.6; say(`<b class="down">다리가 풀렸다!</b>`); shk.classList.remove("hit"); void shk.offsetWidth; shk.classList.add("hit"); }
      const vt = P.vmax * (cramp > 0 ? 0.55 : spFactor(g, P));
      v += (vt - v) * dt / (vt > v ? SP_TAU_UP : SP_TAU_DN);
      pos += v * dt;
      if (pos >= SP_M) {
        finishT = t - (pos - SP_M) / Math.max(0.1, v);
        tape.classList.add("broken"); showCount("FINISH", true); setTimeout(() => { count.className = "sp3count"; }, 650);
        setTimeout(finish, 700);
      }
      if (t > T0 * 2) { finishT = null; finish(); }
    } else if (finishT != null) { v *= 1 - dt * 1.5; pos += v * dt; }
    if (goT && finishT == null) timeEl.textContent = `${t.toFixed(2)}초`;
    else if (finishT != null) timeEl.textContent = `${finishT.toFixed(2)}초`;
    needle.style.transform = `translateX(${(g * (needleW ||= needle.parentElement.clientWidth)).toFixed(1)}px)`;
    hud.classList.toggle("hot", g >= P.lo && g <= P.hi);
    hud.classList.toggle("over", g > P.hi || cramp > 0);
    // 트랙은 내가 달린 만큼 다가옴, 잔디 무늬도 같은 거리만큼
    const run = pos * SP3.M;
    world.style.transform = `translateY(${run.toFixed(1)}px)`; sp3Cull(world, run);
    tile.style.transform = `translateY(${(run % 300).toFixed(1)}px)`;
    const sp = Math.min(1, v / P.vmax);
    legT(meEl, sp);
    rivals.forEach(r => {
      const p = goT ? rPos(r, (now - goT) / 1000) : 0, rv = goT ? (rPos(r, (now - goT) / 1000 + 0.05) - p) / 0.05 : 0;
      d3Place(r.el, r.l * D3.LANE, SP3.ME + (p - pos) * SP3.M);
      r.el.style.zIndex = p < pos ? 6 : 1;
      legT(r.el, Math.min(1, rv / P.vmax));
    });
    // 카메라: 빨라질수록 뒤로 빠지고, 다리가 풀리면 휘청
    cz += ((-sp * 90) - cz) * Math.min(1, dt * 3);
    const wob2 = cramp > 0 ? Math.sin(now / 45) * 2.2 : 0;
    cam.style.transform = `translateZ(${cz.toFixed(1)}px) rotateZ(${wob2.toFixed(2)}deg)`;
    spd.style.opacity = (sp * sp).toFixed(2);
    if (!ended || finishT != null) raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => { ended = true; cancelAnimationFrame(raf); cleanup(); removeEventListener("resize", reW); ro?.disconnect(); st.classList.add("d3stop"); };
}

const GAMES = { shooting, passing, dribble: (...a) => (dr3dOn() ? dribble3d : dribble)(...a), weight, defend, sprint: (...a) => (dr3dOn() ? sprint3d : sprint)(...a) };

// 위에서 본 선수의 겉모습 (§116): 머리 모양·머리색·피부·축구화·긴팔 이너·헤어밴드·주장 완장·체격
// 같은 팀 경기장 위 11명(+교체)은 머리 모양이 서로 겹치지 않게 나눔. 축구화 색은 한 색에 3명까지, 긴팔 이너 2명·헤어밴드 1명까지
// 고흥FC 선수는 data/roster.js 의 얼굴 그림(face)을 따라 머리 모양을 먼저 고르고(같은 얼굴끼리 겹치면 다음 후보),
// 키는 실제 학년(중1 작게 → 중3 크게), 어깨 폭은 성향(철벽·파이터 넓게, 스피드 날렵하게)으로 정함
// 모든 선택은 이름으로 정해져서(무작위 아님) 같은 명단이면 경기마다 같은 모습
import { ROSTER, GOALKEEPERS, CAPTAINS } from "../../data/roster.js";
import { BOOTS as BOOT_PICKS } from "../../data/player.js";

const hsh = (str, salt) => { let h = 2166136261 ^ salt; for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 100000) / 100000; };
const order = (name, salt, list) => list.map(x => [x, hsh(name + x, salt)]).sort((a, b) => a[1] - b[1]).map(x => x[0]);

export const HAIRS = ["part", "fluffy", "spiky", "buzz", "crew", "messy", "long", "twoblock", "bowl", "curly", "slick"];
const FACE_HAIR = { face_01: "buzz", face_02: "bowl", face_03: "part", face_04: "long", face_05: "spiky", face_06: "crew",   // 주인공 얼굴 6가지
  mate_01: "part", mate_02: "fluffy", mate_03: "spiky", mate_04: "buzz", mate_05: "buzz", mate_06: "crew", mate_07: "messy", mate_08: "long",
  mate_09: "twoblock", mate_10: "bowl", mate_11: "curly", mate_12: "slick", mate_13: "fluffy", mate_14: "buzz", mate_15: "part", mate_16: "crew" };
const FACE_HCOL = { mate_08: "#4A3326", mate_11: "#2E241F", mate_15: "#6B4A2E", face_04: "#4A3326" };   // 갈색 머리 얼굴
const FACE_SKIN = { mate_04: "#8A5A3C" };
const SKIN = ["#E9B58F", "#D99E76", "#F1C7A3", "#DDA57C", "#C98A62"];
const HCOL = ["#141416", "#17171C", "#211A17", "#2E241F"];
const BOOTS = ["#141414", "#F2F2F2", "#D7F23A", "#2D6BFF"];
const GRADE_SC = { 1: 0.94, 2: 1.0, 3: 1.07 };
const BUILD = { 철벽: 1.09, 파이터: 1.07, 스피드: 0.92, 테크닉: 0.96, 패서: 0.98, 골잡이: 1.0 };
const POS_W = { GK: 1.04, DF: 1.04, MF: 0.98, FW: 0.97 };
const COHORT_OFF = { "3학년선배": 2, "2학년선배": 1, "동기": 0, "1년후배": -1, "2년후배": -2 };

const roster = new Map([...ROSTER, ...GOALKEEPERS].map(r => [r.name, r]));

// players: buildPlayers 결과(이름·팀·포지션·me). ctx: { grade, myFace, myBoots, captainMe, jn }
// myBoots: 선수 만들기에서 고른 축구화(§150). 내 선수 신발색만 그 색, 나머지는 아래 BOOTS에서
export function assignLooks(players, ctx = {}) {
  const grade = ctx.grade || 1, out = new Array(players.length);
  for (const team of ["us", "them"]) {
    const idx = players.map((p, i) => i).filter(i => players[i].team === team);
    // 나 → 골키퍼 → 나머지(명단 순) 순서로 머리를 고름
    idx.sort((a, b) => (!!players[b].me - !!players[a].me) || ((players[b].pos === "GK") - (players[a].pos === "GK")) || a - b);
    const usedHair = new Set(), boots = [0, 0, 0, 0]; let sleeves = 0, bands = 0;
    for (const i of idx) {
      const p = players[i], key = p.name || p.id, r = team === "us" && !ctx.jn ? roster.get(p.name) : null;
      const face = p.me ? ctx.myFace : r?.face;
      const pref = [FACE_HAIR[face], ...order(key, 1, HAIRS)].filter(Boolean);
      const hair = pref.find(h => !usedHair.has(h)) || pref[0]; usedHair.add(hair);
      const bootI = order(key, 3, [0, 1, 2, 3]).find(b => boots[b] < 3) ?? 0; boots[bootI]++;
      const sleeve = p.pos !== "GK" && sleeves < 2 && hsh(key, 4) < 0.25; if (sleeve) sleeves++;
      const band = face === "face_06" || face === "mate_16" || (bands < 1 && hair !== "long" && hsh(key, 5) < 0.12); if (band) bands++;   // face_06은 그림에 헤어밴드
      const g = p.me ? grade : r ? grade + (COHORT_OFF[r.cohort] ?? 0) : 0;
      const sc = g >= 1 && g <= 3 ? GRADE_SC[g] : 0.95 + hsh(key, 7) * 0.1;
      const wide = r?.style ? BUILD[r.style] : (POS_W[p.pos] || 1) * (0.97 + hsh(key, 8) * 0.06);
      const cap = team === "us" && !ctx.jn && (ctx.captainMe ? p.me : !p.me && p.name === CAPTAINS?.[grade]);
      out[i] = { hair, hcol: FACE_HCOL[face] || (hair === "long" ? "#4A3326" : HCOL[Math.floor(hsh(key, 2) * HCOL.length)]), skin: FACE_SKIN[face] || SKIN[Math.floor(hsh(key, 6) * SKIN.length)],
        boot: (p.me && BOOT_PICKS.find(b => b.id === ctx.myBoots)?.color) || BOOTS[bootI], sleeve, band, cap, gk: p.pos === "GK", sc: Math.max(0.9, Math.min(1.1, sc)), wide };
    }
  }
  return out;
}

// 머리 (오른쪽(+x)이 얼굴 쪽). 피부색 원 위에 덮음
function hairSvg(h, c) {
  const f = `style="fill:${c};stroke:none"`;
  switch (h) {
    case "part": return `<circle cx="-.1" r=".62" ${f}/><path d="M.38 .05Q.1 -.55 -.35 -.45" style="fill:none;stroke:${c};stroke-width:.28;stroke-linecap:round"/><path d="M.3 -.2L-.66 -.14" style="stroke:rgba(255,255,255,.16);stroke-width:.05"/>`;
    case "fluffy": return [[-.08, 0, .66], [.2, -.32, .36], [.24, .1, .34], [.2, .38, .32], [-.38, -.4, .34], [-.38, .4, .34], [-.55, 0, .36]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" ${f}/>`).join("");
    case "spiky": case "messy": {
      const n = h === "spiky" ? 9 : 7, pts = [];
      for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * Math.PI * 2, r = i % 2 ? 0.6 : (h === "spiky" ? 0.76 : 0.7 + (i % 4) * 0.04); pts.push(`${(-0.1 + Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`); }
      return `<polygon points="${pts.join(" ")}" style="fill:${c};stroke:${c};stroke-width:.06;stroke-linejoin:round"/>` + (h === "spiky" ? `<path d="M-.5 .05l-.38 -.12l.2 .2z" ${f}/>` : `<path d="M.25 -.25L.58 -.05L.3 .1L.55 .28L.2 .35" ${f}/>`);
    }
    case "buzz": return `<circle cx="-.02" r=".65" style="fill:${c};stroke:none;opacity:.8"/>`;
    case "long": return `<ellipse cx="-.16" rx=".76" ry=".8" ${f}/><path d="M.42 -.3Q.5 .1 .2 .62Q.05 .3 -.1 .5Z" ${f}/>`;
    case "twoblock": return `<circle cx="-.02" r=".66" style="fill:${c};stroke:none;opacity:.42"/><ellipse cx="-.02" rx=".62" ry=".4" ${f}/>`;
    case "bowl": return `<path d="M.44 -.56A.72 .72 0 1 0 .44 .56Z" ${f}/>`;
    case "curly": return [0, 1, 2, 3, 4, 5, 6, 7, 8].map(k => { const a = k / 9 * Math.PI * 2; return `<circle cx="${(-0.08 + Math.cos(a) * 0.48).toFixed(2)}" cy="${(Math.sin(a) * 0.48).toFixed(2)}" r=".24" ${f}/>`; }).join("") + `<circle cx="-.08" r=".46" ${f}/>`;
    case "slick": return `<ellipse cx="-.16" rx=".64" ry=".6" ${f}/><path d="M.4 -.25L-.7 -.3M.44 0L-.76 0M.4 .25L-.7 .3" style="stroke:rgba(255,255,255,.14);stroke-width:.05"/>`;
    default: return `<circle cx="-.13" r=".6" ${f}/>`;
  }
}

// 선수 한 명 (오른쪽을 보는 자세, 단위 m). pitch.js가 .fig를 돌리고 .lg·.am·.tor·.hd·.bob을 움직임
export function figSvg(L) {
  const hand = L.gk ? `<circle cx=".62" r=".38" style="fill:#EAF6FF;stroke:#6c8aa0;stroke-width:.07"/>` : `<circle cx=".62" r=".28" style="fill:${L.skin};stroke:none"/>`;
  const arm = left => `<g class="am"><ellipse rx=".64" ry=".35" class="fj"/>${L.sleeve ? `<ellipse cx=".38" rx=".32" ry=".29" style="fill:#1b1b22;stroke:none"/>` : ""}${L.cap && left ? `<rect x="-.28" y="-.44" width=".36" height=".88" rx=".06" style="fill:#FFD400;stroke:#8a6d00;stroke-width:.06"/>` : ""}${hand}</g>`;
  const leg = `<g class="lg"><rect x="-.5" y="-.31" width="1.35" height=".62" rx=".31" class="fs"/><ellipse cx=".92" rx=".42" ry=".33" style="fill:${L.boot};stroke:rgba(0,0,0,.35);stroke-width:.05"/></g>`;
  const s = (1.3 * L.sc).toFixed(3);
  // 그림자는 몸과 함께 돌지 않게 .fig 밖에(해는 늘 같은 쪽)
  return `<ellipse cx=".7" cy=".85" rx="${(2.15 * L.sc).toFixed(2)}" ry="${(1.95 * L.sc * L.wide).toFixed(2)}" class="fsh"/><g class="fig"><g transform="scale(${s})"><g class="bob">`
    + `<g transform="scale(1 ${L.wide.toFixed(3)})">${leg}${leg}<g class="tor">${arm(1)}${arm(0)}<ellipse rx="1" ry="1.62" class="fj ft"/><path d="M-.55 -1.25Q.45 -1.5 .8 -.6" class="flt"/></g></g>`
    + `<g class="hd"><circle cx=".1" r=".68" style="fill:${L.skin};stroke:none"/>${hairSvg(L.hair, L.hcol)}${L.band ? `<circle cx=".02" r=".62" style="fill:none;stroke:#fff;stroke-width:.13"/>` : ""}</g></g></g></g>`;
}

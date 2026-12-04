// 선생님 공지(fcg_config/main 의 notice)와 개인 멘트(fcg_students/{학번} 의 notice)를 읽는 작은 도구.
// 읽음 표시는 서버에 쓰지 않고 학생 기기에만 남깁니다 — 학생은 fcg_students/{학번} 의 play·now·lastSeen 만
// 쓸 수 있어서(firestore.rules) '읽었다'를 서버에 저장할 방법이 없고, 저장할 필요도 없습니다.
// 기기를 여러 학생이 쓰므로 학번마다 따로 기록합니다 (예: gfc_notice_seen_20301).
const KEY = sid => `gfc_notice_seen_${String(sid || "").replace(/[^\w-]/g, "")}`;
const KEEP = 40;                 // 한 학생마다 기억할 공지 수 (그보다 많은 공지는 오래된 것부터 잊음)

// 서버에서 읽은 문서 → 화면에 띄울 공지. 모양이 맞지 않으면 null
export function noticeOf(doc) {
  const n = doc?.notice;
  if (!n || typeof n !== "object") return null;
  const id = String(n.id || "").trim().slice(0, 40);
  const body = String(n.body || "").trim();
  if (!id || !body) return null;
  const boost = Math.round(Number(n.boost) || 0);
  return {
    id,
    title: String(n.title || "").trim().slice(0, 60),
    body: body.slice(0, 600),
    boost: boost > 0 ? Math.min(20, boost) : 0,
    at: Number(n.at) || 0,
  };
}

const readIds = sid => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY(sid)) || "[]");
    return Array.isArray(v) ? v.filter(x => typeof x === "string") : [];
  } catch { return []; }
};

export function noticeSeen(sid, id) {
  if (!sid || !id) return false;
  return readIds(sid).includes(id);
}

export function markNoticeSeen(sid, id) {
  if (!sid || !id) return;
  try {
    const ids = readIds(sid).filter(x => x !== id);
    ids.push(id);
    localStorage.setItem(KEY(sid), JSON.stringify(ids.slice(-KEEP)));
  } catch { /* 저장 못 하면 이번만 */ }
}

// 선생님이 보낸 사기 보너스를 아직 게임에 넣지 못했을 때 (학생이 타이틀 화면에서 확인한 경우).
// 다음에 게임을 시작하거나 이어할 때 한 번 넣어 줍니다. 이것도 서버가 아니라 이 기기에만 남습니다.
const BOOST_KEY = sid => `gfc_notice_boost_${String(sid || "").replace(/[^\w-]/g, "")}`;

export function addPendingBoost(sid, boost) {
  const n = Math.round(Number(boost) || 0);
  if (!sid || n <= 0) return 0;
  try {
    const now = Number(localStorage.getItem(BOOST_KEY(sid)) || 0) || 0;
    const v = Math.min(40, now + n);          // 여러 번 쌓여도 한 번에 너무 크지 않게
    localStorage.setItem(BOOST_KEY(sid), String(v));
    return v;
  } catch { return 0; }
}

export function takePendingBoost(sid) {
  if (!sid) return 0;
  try {
    const v = Number(localStorage.getItem(BOOST_KEY(sid)) || 0) || 0;
    if (v > 0) localStorage.removeItem(BOOST_KEY(sid));
    return v;
  } catch { return 0; }
}

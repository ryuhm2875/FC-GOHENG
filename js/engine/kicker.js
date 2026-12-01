// 세트피스 전담 키커 (CK·FK·PK): 조건을 처음 채운 주에 감독님이 임명하고 메일을 보냅니다.
// 경기 엔진은 state.flags.kicker[key]가 켜져 있고 내가 경기장 위에 있으면 그 자리를 나에게 맡깁니다 (match.js의 S.pickTaker).
import { mail } from "../state.js";

export const KICKER_SLOTS = [
  { key: "corner", badge: "CK", label: "코너킥 전담", kind: "corner",
    title: "코너킥은 이제 네가 찬다",
    body: (n) => `${n}, 이번 주부터 우리 코너킥은 네가 차라.\n\n코너킥 하나로 경기가 바뀌는 걸 너도 봤을 거다. 아무나 서는 자리가 아니다. 공을 올릴지, 짧게 줄지, 그 판단까지 네가 해라.\n\n부담 갖지 마라. 네 발이면 충분하다.` },
  { key: "fk", badge: "FK", label: "프리킥 전담", kind: "fk",
    title: "프리킥은 이제 네가 찬다",
    body: (n) => `${n}, 이번 주부터 프리킥은 네가 차라.\n\n골문 앞이든 멀리서든, 멈춘 경기를 다시 여는 건 결국 차는 사람 몫이다. 벽 너머를 볼 줄 아는 선수가 우리 팀에 너 하나뿐이더라.\n\n연습할 때 벽 세워 놓고 한 번씩 더 차 봐라.` },
  { key: "pk", badge: "PK", label: "페널티킥 전담", kind: "pk",
    title: "페널티킥은 이제 네가 찬다",
    body: (n) => `${n}, 이번 주부터 페널티킥은 네가 차라.\n\n페널티킥은 실력보다 배짱이다. 골키퍼 눈을 보지 말고, 네가 정한 곳으로 그냥 차라. 못 넣어도 다음엔 또 네 차례다.\n\n그 자리에 설 수 있는 선수는 많지 않다.` },
];

export const KICKER_KIND = { corner: "corner", fk: "fk", pk: "pk" };   // 경기 재시작 종류 → 전담 자리

// 임명 조건 (plan: 공격 자리 조건과 감독 신뢰, PK는 슈팅·집중력)
export function kickerTest(state, key) {
  const st = state.player.stats, t = st.tech, mn = st.mental;
  if (key === "corner" || key === "fk") {
    if (!(t.pass >= 65 || t.cross >= 65 || t.shoot >= 65)) return false;
    return state.relations.coach >= 55;
  }
  if (key === "pk") {
    if (!(t.shoot >= 68 && mn.focus >= 60)) return false;
    return state.relations.coach >= 55 || !!state.flags.captain;
  }
  return false;
}

// 이번 주에 처음 채운 자리를 기록하고 감독님 메일을 보냅니다. 새로 맡은 자리 목록을 돌려줍니다
export function kickerWeekly(state) {
  state.flags.kicker ||= {};
  const got = KICKER_SLOTS.filter(s => !state.flags.kicker[s.key] && kickerTest(state, s.key));
  if (!got.length) return [];
  for (const s of got) state.flags.kicker[s.key] = true;
  // 부르는 이름: 세 글자면 이름만, 받침 있으면 "아" 없으면 "야" (민준아, 지후야) — 다른 대사의 {given|아/야}와 같음 (§108)
  const full = state.player.name, given = full.length === 3 ? full.slice(1) : full;
  const last = given.charCodeAt(given.length - 1), name = given + (last >= 0xAC00 && last <= 0xD7A3 && (last - 0xAC00) % 28 ? "아" : "야");
  if (got.length > 1) {
    const what = got.map(s => s.label.replace(" 전담", "")).join("·");
    const each = got.map(s => s.key === "pk"
      ? "페널티킥은 실력보다 배짱이다. 골키퍼 눈을 보지 말고, 네가 정한 곳으로 그냥 차라."
      : "멈춰 있는 공을 어디로 보낼지는 차는 사람이 정하는 거다. 올릴지, 짧게 줄지, 그 판단까지 네가 해라.");
    mail(state, "coach", `${what} 전담`,
      `${name}, 이번 주부터 우리 ${what}은 네가 차라.\n\n${[...new Set(each)].join("\n\n")}\n\n부담 갖지 마라. 연습할 때 한 번씩 더 차 보면 된다.`);
  } else {
    const s = got[0];
    mail(state, "coach", s.title, s.body(name));
  }
  return got.map(s => s.key);
}

// 화면 표시용 배지 (FK 전담, CK 전담, PK 전담)
export function kickerBadges(state) {
  const f = state.flags?.kicker || {};
  return KICKER_SLOTS.filter(s => f[s.key]).map(s => ({ badge: s.badge, label: `${s.badge} 전담`, full: s.label }));
}
export const kickerOf = (state, key) => !!(state.flags?.kicker || {})[key];

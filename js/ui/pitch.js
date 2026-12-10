// 경기장 그리기: 경기 엔진의 경기장 시뮬레이션(engine/sim.js)이 기록한 장면(frames)을 그대로 재생합니다.
// 선수와 공의 움직임은 모두 시뮬레이션이 정하고, 여기서는 0.1초 간격의 기록 사이를 부드럽게 이어 그리기만 함.
// 좌표는 엔진 기준(우리 팀이 오른쪽 +x로 공격, 105×68). 후반 진영 교체는 그릴 때만 뒤집음
// frame: Float32Array [시뮬레이션 시각, 공 x, 공 y, 공 높이, 선수0 x, 선수0 y, 선수1 x, ..., 공 가진 선수 번호(-1 없음)] (players와 같은 순서)

export function createPitch({ svg, players, dotEls, ballEl, shadowEl, trailEl = null, calm = false }) {
  const N = players.length;
  // 처음 그릴 때 쓴 CSS 위치는 지우고 SVG transform 속성으로 (아이폰 사파리에서 더 부드러움)
  for (const p of players) { const el = dotEls[p.id]; if (el) el.style.transform = ""; }
  ballEl.style.transform = ""; shadowEl.style.transform = "";
  // 재생 배속: 보통도 실제 시간보다 조금 빠르게 (경기 하나가 3분 남짓)
  const SPEED = { normal: 1.35, fast: 3 };
  const S = { buf: [], i: 0, clock: 0, scale: SPEED.normal, flipped: false, dead: false, cur: null, onTime: null, paused: false, slow: 1 };
  let raf = 0, last = 0;

  // ── 그리기 ──
  const SX = x => (S.flipped ? 105 - x : x), SY = y => (S.flipped ? 68 - y : y);
  const put = (el, v) => { if (el._t !== v) { el._t = v; el.setAttribute("transform", v); } };
  const pos = new Float32Array(4 + N * 2);
  // 겹침 풀기 (§103, §104): 화면에서만 바둑알끼리 비켜 서게 해 번호가 읽히게. 엔진 좌표는 그대로.
  // 휙휙 튀지 않게: ① 밀어내는 방향을 '지금 그려진 자리'로 정해 두 알이 스칠 때 방향이 뒤집히지 않음(서로 돌아 지나감)
  // ② 시간 기준으로 조금씩 움직이고(밀기 0.15초, 돌아오기 0.8초), 비켜 서는 속도에 상한(초당 3.5), 그 속도도 0.1초에 걸쳐 붙고 멎음
  // 공 가진 선수는 밀지 않고 제자리로 빨리 돌아옴(공과 떨어지지 않게)
  const PX = new Float32Array(N), PY = new Float32Array(N), CX = new Float32Array(N), CY = new Float32Array(N), OX = new Float32Array(N), OY = new Float32Array(N), VX = new Float32Array(N), VY = new Float32Array(N);
  const DUEL_GAP = 2.0, GAP = 4.0, MAXOFF = 2.2, VMAX = 3.5, T_PUSH = 0.15, T_HOME = 0.8, T_HOLD = 0.2, T_ACC = 0.1;
  let lastSpread = 0;
  function spread(hold) {
    const now = performance.now(), dt = calm ? 1 : Math.min(0.1, Math.max(0, (now - lastSpread) / 1000)); lastSpread = now;
    if (!dt) return;
    CX.fill(0); CY.fill(0);
    const bxS = SX(pos[1]), byS = SY(pos[2]);
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      let dx = PX[i] + OX[i] - PX[j] - OX[j], dy = PY[i] + OY[i] - PY[j] - OY[j];
      // 공을 다투는 두 사람(공 가진 선수와 상대, 흘러 있는 공 곁의 두 팀)은 몸이 닿을 만큼(2m)만 띄움 (§114: 4m로 밀어 공을 안 뺏으러 가는 것처럼 보이던 것)
      const duel = players[i].team !== players[j].team && (i === hold || j === hold || (hold < 0 && Math.hypot(PX[i] - bxS, PY[i] - byS) < 4 && Math.hypot(PX[j] - bxS, PY[j] - byS) < 4));
      const gap = duel ? DUEL_GAP : GAP;
      const d2 = dx * dx + dy * dy; if (d2 >= gap * gap) continue;
      let d = Math.sqrt(d2); if (d < 1e-3) { dx = 1; dy = i < j ? 0.4 : -0.4; d = Math.hypot(dx, dy); }
      const wi = i === hold ? 0 : 1, wj = j === hold ? 0 : 1; if (!wi && !wj) continue;
      const c = (gap - d) / (wi + wj), nx = dx / d, ny = dy / d;
      CX[i] += nx * c * wi; CY[i] += ny * c * wi; CX[j] -= nx * c * wj; CY[j] -= ny * c * wj;
    }
    const kp = calm ? 1 : 1 - Math.exp(-dt / T_PUSH), step = calm ? 99 : VMAX * dt;
    for (let k = 0; k < N; k++) {
      const kh = calm ? 1 : 1 - Math.exp(-dt / (k === hold ? T_HOLD : T_HOME));
      let tx = OX[k] + CX[k] * kp - OX[k] * kh, ty = OY[k] + CY[k] * kp - OY[k] * kh;
      const m = Math.hypot(tx, ty); if (m > MAXOFF) { tx *= MAXOFF / m; ty *= MAXOFF / m; }
      let mx = tx - OX[k], my = ty - OY[k]; const ms = Math.hypot(mx, my); if (ms > step) { mx *= step / ms; my *= step / ms; }
      if (calm) { OX[k] += mx; OY[k] += my; continue; }
      const ka = 1 - Math.exp(-dt / T_ACC);                       // 비켜 서는 속도도 서서히 붙고 서서히 멎음
      VX[k] += (mx / dt - VX[k]) * ka; VY[k] += (my / dt - VY[k]) * ka;
      OX[k] += VX[k] * dt; OY[k] += VY[k] * dt;
    }
  }
  function render() {
    if (!calm && S.buf.length > 2) scan();
    for (let k = 0; k < N; k++) { PX[k] = SX(pos[4 + k * 2]); PY[k] = SY(pos[5 + k * 2]); }
    spread(S.buf.length ? Math.round(S.buf[S.i][4 + N * 2] ?? -1) : -1);
    const bx0 = SX(pos[1]), by0 = SY(pos[2]), dc = S.clock - figClock;
    const hk0 = S.buf.length ? Math.round(S.buf[S.i][4 + N * 2] ?? -1) : -1;
    // 공격·수비 팀: 공을 다투며 0.4초 안에 주인이 바뀌는 건 무시 (몸 방향이 들썩이지 않게)
    if (hk0 >= 0 && hk0 < N) { const t = players[hk0].team; if (t !== holdCand) { holdCand = t; holdSince = S.clock; } if (!holdTeam || S.clock - holdSince >= 0.4 || dc < 0 || dc > 0.5) holdTeam = t; }
    for (let k = 0; k < N; k++) {
      const el = dotEls[players[k].id];
      if (!el) continue;
      const X = PX[k] + OX[k], Y = PY[k] + OY[k];
      put(el, `translate(${X.toFixed(2)} ${Y.toFixed(2)})`);
      pose(k, el, X, Y, dc, bx0, by0, hk0);
    }
    figClock = S.clock;
    if (!calm) dustTick();
    const x = SX(pos[1]), y = SY(pos[2]), z = pos[3];
    put(ballEl, `translate(${x.toFixed(2)} ${(y - z).toFixed(2)}) scale(${(1 + z * 0.06).toFixed(3)})`);
    put(shadowEl, `translate(${x.toFixed(2)} ${(y + 0.7).toFixed(2)}) scale(${Math.max(0.5, 1 - z * 0.07).toFixed(3)})`);
    const op = Math.max(0.25, 1 - z * 0.1).toFixed(2);
    if (shadowEl._o !== op) { shadowEl._o = op; shadowEl.setAttribute("opacity", op); }
    // 공 가진 선수: 엔진이 기록한 선수(프레임 맨 끝)의 고리를 밝히고 이름을 띄움. 이름은 공이 떠난 뒤 0.6초 더 보임(원터치 패스도 읽히게). 나는 '나' 표시가 있어 이름은 뺌
    const hk = S.buf.length ? Math.round(S.buf[S.i][4 + N * 2] ?? -1) : -1;
    if (hk !== hasK) {
      if (hasK >= 0) dotEls[players[hasK].id]?.classList.remove("has");
      if (hk >= 0 && hk < N) {
        const el = dotEls[players[hk].id];
        if (el) { el.classList.add("has"); if (nameK >= 0 && nameK !== hk) dotEls[players[nameK].id]?.classList.remove("hold");
          const nm = el.querySelector(".nm"); if (nm && !players[hk].me) { nm.textContent = players[hk].name || ""; el.classList.add("hold"); nameK = hk; } else nameK = -1; }
      } else nameOff = S.clock + 0.6;
      hasK = hk;
    }
    if (hasK < 0 && nameK >= 0 && (S.clock >= nameOff || S.clock < nameOff - 0.7)) { dotEls[players[nameK].id]?.classList.remove("hold"); nameK = -1; }
    // 공 꼬리: 빠르게 날아가는 공(패스·슈팅) 뒤에 0.28초 동안 지나온 길을 옅게
    if (trailEl) {
      const by = y - z, lastT = trail.length ? trail[trail.length - 1] : null;
      if (lastT && (S.clock < lastT[2] || Math.hypot(x - lastT[0], by - lastT[1]) > 6)) trail.length = 0;   // 이어지지 않는 장면(진영 교체·건너뛰기)
      if (!lastT || S.clock > lastT[2]) trail.push([x, by, S.clock]);
      while (trail.length && trail[0][2] < S.clock - 0.36) trail.shift();
      let d = "", o = "0";
      if (trail.length > 2) {
        const a = trail[0], dt = S.clock - a[2], sp = dt > 0.05 ? Math.hypot(x - a[0], by - a[1]) / dt : 0;
        if (sp > 13) { d = "M" + trail.map(q => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join("L"); o = Math.min(0.7, 0.2 + (sp - 13) / 30).toFixed(2); }
      }
      if (trailEl._d !== d) { trailEl._d = d; trailEl.setAttribute("d", d); if (glowEl) glowEl.setAttribute("d", d); }
      if (trailEl._o !== o) { trailEl._o = o; trailEl.setAttribute("opacity", o); if (glowEl) glowEl.setAttribute("opacity", (o * 0.55).toFixed(2)); }
    }
    S.after?.();                                          // §149 쿼터뷰 시험판이 같은 순간을 덮어 그림
  }
  // 위에서 본 선수의 몸 방향과 팔다리 (§111·§112). 경기 시계 기준이라 배속·느린 화면에 맞춰 움직임
  // 속도 = 화면 위치 변화(겹침 풀기 포함). 0.5초 넘게 끊기거나 5m 넘게 튀면(후반 진영 교체 등) 새로 시작
  // 몸 방향(§112):
  //  · 공 가진 선수: 달리는 쪽
  //  · 수비하는 팀(공을 안 가진 팀): 천천히 물러나거나 옆으로 움직이면 공을 본 채로 뒷걸음·게걸음.
  //    빨라지면(선수마다 초속 3.6~4.8m 넘게) 몸을 홱 돌려 달리는 쪽으로. 공이 38m 넘게 멀면 그냥 달리는 쪽
  //    공 쪽으로 다가갈 때는 어차피 달리는 쪽 = 공 쪽이라 모드를 바꾸지 않음(공과 80도 넘게 벌어져야 뒷걸음 모드, 57도 안이면 풀림)
  //  · 공격하는 팀: 달리는 쪽(공에서 멀어지며 뛸 때도). 대신 고개를 돌려 공을 봄
  //  · 골키퍼: 늘 공 쪽 (아주 빨리 뛸 때만 달리는 쪽)
  //  · 거의 서 있으면(0.8m/s 밑, 1.6m/s 넘어야 다시 움직임으로 봄) 공 쪽. 모드도 문턱을 두 개 둬서(±0.6m/s) 깜빡이지 않게
  // 도는 속도: 선수마다 조금씩 다름(초당 7.5~11rad, 홱 돌아 뛸 땐 1.5배), 처음은 빠르게 끝은 부드럽게
  // 다리: 몸 방향과 이동 방향의 차이로 달리기(앞) / 뒷걸음(짧고 잦은 걸음) / 게걸음(두 발을 벌렸다 모음)을 섞음
  const LX = new Float32Array(N), LY = new Float32Array(N), FVX = new Float32Array(N), FVY = new Float32Array(N), ANG = new Float32Array(N), PH = new Float32Array(N), CEL = new Float32Array(N);
  const HEAD = new Float32Array(N), MODE = new Uint8Array(N), STAND = new Uint8Array(N).fill(1), SWT = new Float32Array(N).fill(-9), STT = new Float32Array(N).fill(-9);   // MODE 0 = 달리는 쪽, 1 = 공 쪽(뒷걸음·게걸음)
  const tr = (k, s) => { const v = Math.sin(k * 12.9898 + s * 78.233) * 43758.5453; return v - Math.floor(v); };   // 선수마다 고정된 0~1
  const TURN = Float32Array.from(players, (_, k) => 7.5 + tr(k, 1) * 3.5);
  const BACK = Float32Array.from(players, (p, k) => (p.pos === "GK" ? 5.5 : 3.6 + tr(k, 2) * 1.2));
  const CAD = Float32Array.from(players, (_, k) => 1.75 + tr(k, 3) * 0.3);
  const GKF = Uint8Array.from(players, p => (p.pos === "GK" ? 1 : 0));
  let figClock = -1, holdTeam = null, holdCand = null, holdSince = 0; const DBG = location.search.includes("dev") ? {} : null, NAIVE = location.search.includes("naive");
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  // ── §148 동작: 패스 킥·슈팅·헤더·골키퍼 다이빙·서서 하는 태클·슬라이딩 ──
  // 경기 엔진은 그대로, 재생 중인 경기장 기록(공의 속도가 확 바뀐 순간, 공 주인이 상대 팀으로 바뀐 순간)을 몇 칸 앞서 읽어 그림만 바꿈
  // ACT: 동작 종류, ACT_T: 시작 시각(경기 시계, 공에 닿는 순간보다 조금 앞), ACT_A: 동작 방향(화면 기준 각도), ACT_S: 다이빙 방향(몸 기준 ±1)
  const A_PASS = 1, A_SHOT = 2, A_HEAD = 3, A_DIVE = 4, A_TACKLE = 5, A_SLIDE = 6;
  const DUR = [0, 0.34, 0.46, 0.38, 0.72, 0.36, 0.62], LEAD = [0, 0.12, 0.16, 0.1, 0.12, 0.1, 0.14];   // LEAD: 공에 닿기 전 준비 동작 시간
  const ACT = new Uint8Array(N), ACT_T = new Float32Array(N).fill(-99), ACT_A = new Float32Array(N), ACT_S = new Float32Array(N);
  const HI = 4 + N * 2;
  let scanBuf = null, scanI = 0, lastH = -1, lastHt = -99, lastHf = null;
  const dirA = (vx, vy) => (S.flipped ? Math.atan2(-vy, -vx) : Math.atan2(vy, vx));
  function act(k, type, t, ang) {
    const cur = ACT[k], busy = cur && t - ACT_T[k] < DUR[cur];
    if (busy && type <= cur) return;                         // 하던 동작이 더 크면 그대로 (슈팅 중에 패스로 바뀌지 않게)
    ACT[k] = type; ACT_T[k] = t - LEAD[type]; ACT_A[k] = ang; ACT_S[k] = 0;
  }
  function detect(i) {
    const B = S.buf, a = B[i - 2], b = B[i - 1], c = B[i];
    const dt0 = b[0] - a[0], dt1 = c[0] - b[0];
    if (!(dt0 > 0 && dt1 > 0 && dt0 < 0.3 && dt1 < 0.3)) return;
    const v0x = (b[1] - a[1]) / dt0, v0y = (b[2] - a[2]) / dt0, v1x = (c[1] - b[1]) / dt1, v1y = (c[2] - b[2]) / dt1;
    const s0 = Math.hypot(v0x, v0y), s1 = Math.hypot(v1x, v1y), dv = Math.hypot(v1x - v0x, v1y - v0y);
    const h0 = Math.round(b[HI] ?? -1), h1 = Math.round(c[HI] ?? -1);
    // 태클: 공 주인이 바로 옆(3.5m) 상대에게 넘어감 (공이 0.5초 안 떠 있다가 넘어가도). 빠르게 달려들었으면 슬라이딩
    if (h0 >= 0) { lastH = h0; lastHt = b[0]; lastHf = b; }
    if (h1 >= 0 && h1 !== h0 && lastH >= 0 && lastH !== h1 && c[0] - lastHt < 0.5 && players[lastH].team !== players[h1].team && players[h1].pos !== "GK") {
      const L = lastHf, d = Math.hypot(L[4 + lastH * 2] - L[4 + h1 * 2], L[5 + lastH * 2] - L[5 + h1 * 2]);
      if (d < 3.5) {
        const q = B[Math.max(0, i - 4)], sp = Math.hypot(c[4 + h1 * 2] - q[4 + h1 * 2], c[5 + h1 * 2] - q[5 + h1 * 2]) / Math.max(0.05, c[0] - q[0]);
        act(h1, sp > 5.4 ? A_SLIDE : A_TACKLE, L[0], dirA(L[1] - L[4 + h1 * 2], L[2] - L[5 + h1 * 2]));
      }
      lastH = -1;
    }
    // 공을 찬 순간: 공 속도가 확 바뀌고 빨라짐 → 공 가까이(2.4m) 있던 선수
    if (dv < 7 || s1 < 7) return;
    let kk = -1, kd = 2.4;
    for (let k = 0; k < N; k++) { const d = Math.hypot(b[4 + k * 2] - b[1], b[5 + k * 2] - b[2]); if (d < kd || (k === h0 && d < 2.4)) { kd = k === h0 ? -1 : d; kk = k; } }
    if (kk < 0) return;
    const pl = players[kk], gk = pl.pos === "GK", ang = dirA(v1x, v1y);
    if (gk) {                                                  // 골키퍼: 자기 골문 쪽으로 빠르게 오던 공을 쳐 냄 → 다이빙
      const own = pl.team === "us" ? 0 : 105;
      if (s0 > 10 && (own - b[1]) * v0x > 0 && Math.abs(b[1] - own) < 20 && Math.hypot(b[4 + kk * 2] - b[1], b[5 + kk * 2] - b[2]) > 0.8) act(kk, A_DIVE, b[0], dirA(b[1] - b[4 + kk * 2], b[2] - b[5 + kk * 2]));
      else act(kk, A_PASS, b[0], ang);
      return;
    }
    if (b[3] > 0.7) return act(kk, A_HEAD, b[0], ang);        // 공이 떠 있을 때 튕겨 나감 (경기장 기록의 공 높이는 낮게 잡혀 있어 0.7m부터 머리로 봄)
    const gx = pl.team === "us" ? 105 : 0, toGoal = (gx - b[1]) * v1x > 0, yAt = b[2] + v1y * (gx - b[1]) / (v1x || 1e-6);
    act(kk, toGoal && s1 > 16 && Math.abs(gx - b[1]) < 45 && Math.abs(yAt - 34) < 10 ? A_SHOT : A_PASS, b[0], ang);
  }
  function scan() {
    if (S.buf !== scanBuf) { scanBuf = S.buf; scanI = Math.max(1, S.i); lastH = -1; }   // 기록이 새로 시작되거나 앞부분을 버렸으면 지금 자리부터
    if (scanI < S.i - 1) scanI = S.i - 1;
    const to = Math.min(S.buf.length - 1, S.i + 3);
    for (let i = Math.max(2, scanI + 1); i <= to; i++) detect(i);
    scanI = Math.max(scanI, to);
  }
  // 슬라이딩 때 잔디 자국 (몇 개를 돌려 씀)
  const DUST = [];
  for (let i = 0; i < 4; i++) { const e = document.createElementNS("http://www.w3.org/2000/svg", "ellipse"); e.setAttribute("class", "dust"); e.setAttribute("rx", "0.9"); e.setAttribute("ry", "0.45"); e.setAttribute("opacity", "0"); svg.insertBefore(e, svg.querySelector(".dot")); DUST.push({ e, t: -99, k: -1 }); }
  let dustN = 0;
  const puff = (X, Y, ang) => { const d = DUST[dustN++ % DUST.length]; d.t = S.clock; d.e.setAttribute("transform", `translate(${X.toFixed(2)} ${Y.toFixed(2)}) rotate(${(ang * 57.2958).toFixed(0)})`); };
  const dustTick = () => { for (const d of DUST) { const e = S.clock - d.t, o = e >= 0 && e < 0.8 ? (0.5 * (1 - e / 0.8)).toFixed(2) : "0"; if (d.e._o !== o) { d.e._o = o; d.e.setAttribute("opacity", o); } } };
  const figOf = el => el._f || (el._f = { rot: el.querySelector(".fig"), hd: el.querySelector(".fig .hd"), tor: el.querySelector(".fig .tor"), bob: el.querySelector(".fig .bob"), lg: el.querySelectorAll(".fig .lg"), am: el.querySelectorAll(".fig .am") });
  function pose(k, el, X, Y, dc, bx, by, hold) {
    const f = figOf(el); if (!f.rot) return;
    const tele = Math.abs(X - LX[k]) > 5 || Math.abs(Y - LY[k]) > 5, jump = !(dc > 0 && dc < 0.5) || tele;
    if (!(dc > 0) && !tele && figClock >= 0) return;                     // 같은 시각을 다시 그릴 때(멈춤 등)는 그대로
    const toBall = Math.atan2(by - Y, bx - X), ballD = Math.hypot(bx - X, by - Y);
    if (jump) { FVX[k] = FVY[k] = 0; if (figClock < 0 || tele) { ANG[k] = toBall; HEAD[k] = 0; MODE[k] = 1; STAND[k] = 1; } }
    else { const a = Math.min(1, dc * 4.5); FVX[k] += ((X - LX[k]) / dc - FVX[k]) * a; FVY[k] += ((Y - LY[k]) / dc - FVY[k]) * a; }
    LX[k] = X; LY[k] = Y;
    const sp = Math.hypot(FVX[k], FVY[k]), vel = Math.atan2(FVY[k], FVX[k]), team = players[k].team;
    // 어느 쪽을 볼지
    let look, urgent = false; const m0 = MODE[k];
    if (S.clock - STT[k] > 0.4) { if (STAND[k]) { if (sp > 1.6) { STAND[k] = 0; STT[k] = S.clock; } } else if (sp < 0.8) { STAND[k] = 1; STT[k] = S.clock; } }
    if (k === hold) { MODE[k] = 0; look = STAND[k] ? ANG[k] : vel; urgent = true; }   // 공 몰고 꺾을 땐 빨리 돎
    else if (STAND[k]) { MODE[k] = 1; look = toBall; }
    else {
      const away = Math.abs(wrap(vel - toBall)), bp = BACK[k];
      const defending = GKF[k] || (holdTeam && holdTeam !== team);
      if (!defending) { if (MODE[k] && (sp > 2.5 || S.clock - SWT[k] > 1.2)) { MODE[k] = 0; SWT[k] = S.clock; if (DBG) DBG.x_att = (DBG.x_att || 0) + 1; } }   // 공을 되찾아도 천천히 움직이는 동안은 곧장 돌아서지 않음
      else if (S.clock - SWT[k] < 0.7 && sp < bp + 1.5) { /* 방금 바꿨으면 0.7초는 유지 (아주 빨라질 때만 예외) */ }
      else if (MODE[k]) { if (sp > bp + 0.6 || ballD > 38 || (away < 1.0 && !GKF[k])) { MODE[k] = 0; SWT[k] = S.clock; if (DBG) { const r = sp > bp + 0.6 ? "x_sp" : ballD > 38 ? "x_far" : "x_tow"; DBG[r] = (DBG[r] || 0) + 1; } } }
      else if ((away > 1.4 || GKF[k]) && ballD < 32 && (sp < bp - 0.6 || sp < 1.6)) { MODE[k] = 1; SWT[k] = S.clock; }
      look = MODE[k] ? toBall : vel;
      urgent = !MODE[k] && Math.abs(wrap(vel - ANG[k])) > 2.0;
    }
    if (DBG && MODE[k] !== m0) { const key = (k === hold ? "hold" : STAND[k] ? "stand" : (GKF[k] || (holdTeam && holdTeam !== team)) ? "def" : "att") + MODE[k]; DBG[key] = (DBG[key] || 0) + 1; }
    if (NAIVE) look = STAND[k] ? toBall : vel;
    if (!jump) {
      // 공을 보며 설 때·뒷걸음칠 때는 몸은 느긋하게 돌고(0.5배) 빠른 공은 고개가 따라감
      // 빨리 달릴수록 크게 돌며 꺾임(제자리에서 홱 돌지 못함): 초속 7m에서 0.7배 (돌아서 뛰는 순간·공 몰기는 예외)
      const ballLook = look === toBall, da = wrap(look - ANG[k]), run = urgent || ballLook ? 1 : 1.15 - 0.45 * Math.min(1, sp / 7);
      const cap = TURN[k] * (urgent ? 1.5 : ballLook ? 0.5 : run) * dc;
      ANG[k] = wrap(ANG[k] + Math.max(-cap, Math.min(cap, da * Math.min(1, dc * (ballLook ? 4 : urgent ? 14 : 9)))));
    }
    // 고개: 공 쪽으로 70도까지 (공 가진 선수는 조금만)
    // 서 있을 땐 공을 보면서도 고개를 좌우로 살짝(±17도) 돌려 주변을 살핌 — 선수마다 박자 다름
    const scan = STAND[k] && k !== hold && !calm ? 0.3 * Math.sin(S.clock * (0.7 + CAD[k] * 0.2) + k * 1.7) * Math.max(0, Math.sin(S.clock * 0.31 + k)) : 0;
    const hw = Math.max(-1.2, Math.min(1.2, wrap(toBall - ANG[k]) + scan)) * (k === hold ? 0.3 : 1);
    HEAD[k] += (hw - HEAD[k]) * (jump ? 1 : Math.min(1, dc * 12));
    // 다리·팔
    const rel = sp > 0.3 ? wrap(vel - ANG[k]) : 0, fw = Math.cos(rel), side = Math.abs(Math.sin(rel)), back = fw < -0.3;
    PH[k] += sp * (jump ? 0 : dc) * CAD[k] * (back ? 1.45 : 1 + side * 0.3);
    const amp = calm ? 0 : Math.min(1, sp / 4.5) * (back ? 0.6 : 1), s1 = Math.sin(PH[k]) * amp;
    const sx = s1 * 0.78 * fw, spread = side * 0.32 * amp * (0.5 + 0.5 * Math.sin(PH[k] * 2)) + (STAND[k] ? 0.1 : 0);   // 서 있으면 발을 어깨너비로
    CEL[k] += ((el.classList.contains("cele") ? 1 : 0) - CEL[k]) * (calm ? 1 : Math.min(1, (jump ? 0.1 : dc) * 5));
    const c = CEL[k], out = (1 - fw) * 0.12 * Math.min(1, sp / 2), ay = 1.45 + out + c * 1.05, ax = -s1 * 0.45 * Math.max(0, fw) * (1 - c);
    // §148 동작 중이면 몸 방향·팔다리를 덮어씀 (끝나면 위의 평소 모습으로 자연스럽게 돌아옴)
    const at = ACT[k] && !calm ? S.clock - ACT_T[k] : -1, ty = ACT[k];
    if (at >= 0 && at < DUR[ty]) {
      const u = at / DUR[ty], w = Math.sin(Math.PI * u);
      if (ty !== A_DIVE && !jump) {                         // 차는 쪽·공 쪽으로 몸을 조금 돌림 (최대 30~43도, 초당 10rad까지: 홱 돌았다 돌아오며 몸이 들썩이지 않게)
        const lim = ty === A_SHOT || ty === A_SLIDE ? 0.75 : ty === A_PASS ? 0.5 : 0.65, want = Math.max(-lim, Math.min(lim, wrap(ACT_A[k] - ANG[k])));
        const cap = 10 * dc; ANG[k] = wrap(ANG[k] + Math.max(-cap, Math.min(cap, want * Math.min(1, dc * 12))));
      }
      const deg = (ANG[k] * 57.2958).toFixed(0);
      if (ty === A_PASS || ty === A_SHOT) {
        const amp = ty === A_SHOT ? 1.75 : 1.05, c0 = LEAD[ty] / DUR[ty];   // c0: 공에 닿는 순간
        const sw = u < c0 * 0.7 ? -0.65 * (u / (c0 * 0.7)) : u < c0 ? -0.65 + (amp + 0.65) * ((u - c0 * 0.7) / (c0 * 0.3)) : amp * (1 - Math.pow((u - c0) / (1 - c0), 2));   // 뒤로 뺐다가 → 차고 → 앞에 남았다 돌아옴
        put(f.rot, `rotate(${deg})`);
        put(f.lg[0], `translate(-0.2 -0.66)`); put(f.lg[1], `translate(${sw.toFixed(2)} 0.5)`);
        const sp2 = 1.45 + 0.55 * w * amp;
        put(f.am[0], `translate(${(0.2 * w).toFixed(2)} ${(-sp2).toFixed(2)}) rotate(${(-28 * w).toFixed(0)})`); put(f.am[1], `translate(${(-0.25 * w).toFixed(2)} ${sp2.toFixed(2)}) rotate(${(22 * w).toFixed(0)})`);
        if (f.tor) put(f.tor, `rotate(${(-(ty === A_SHOT ? 24 : 12) * Math.max(-0.4, Math.min(1, sw / amp))).toFixed(0)})`);
        if (f.bob) put(f.bob, `scale(${(1 + (ty === A_SHOT ? 0.05 : 0.02) * w).toFixed(3)})`);
        return;
      }
      if (ty === A_TACKLE) {                                   // 서서 하는 태클: 공 쪽으로 한 다리를 쭉, 몸은 조금 낮게
        const ext = 1.85 * Math.sin(Math.PI * Math.min(1, u * 1.4));
        put(f.rot, `rotate(${deg})`);
        put(f.lg[0], `translate(-0.35 -0.62)`); put(f.lg[1], `translate(${ext.toFixed(2)} 0.62)`);
        put(f.am[0], `translate(-0.2 ${(-1.6 - 0.3 * w).toFixed(2)}) rotate(${(-20 * w).toFixed(0)})`); put(f.am[1], `translate(-0.2 ${(1.6 + 0.3 * w).toFixed(2)}) rotate(${(20 * w).toFixed(0)})`);
        if (f.tor) put(f.tor, `rotate(${(-14 * w).toFixed(0)})`);
        if (f.bob) put(f.bob, `scale(${(1 - 0.07 * w).toFixed(3)})`);
        return;
      }
      if (ty === A_SLIDE) {                                    // 슬라이딩: 몸을 눕혀 두 다리를 앞으로, 뒤에 잔디 자국
        const lie = Math.min(1, u * 4) * (u > 0.75 ? (1 - u) / 0.25 : 1);
        put(f.rot, `rotate(${deg}) translate(${(-0.5 * lie).toFixed(2)} 0) scale(${(1 + 0.22 * lie).toFixed(3)} ${(1 - 0.2 * lie).toFixed(3)})`);
        put(f.lg[0], `translate(${(1.35 * lie).toFixed(2)} -0.4)`); put(f.lg[1], `translate(${(1.6 * lie).toFixed(2)} 0.4)`);
        put(f.am[0], `translate(${(-0.7 * lie).toFixed(2)} -1.7) rotate(${(-35 * lie).toFixed(0)})`); put(f.am[1], `translate(${(-0.7 * lie).toFixed(2)} 1.7) rotate(${(35 * lie).toFixed(0)})`);
        if (f.tor) put(f.tor, "rotate(0)");
        if (f.bob) put(f.bob, `scale(${(1 - 0.06 * lie).toFixed(3)})`);
        if (f.hd) put(f.hd, `translate(${(-0.45 * lie).toFixed(2)} 0)`);
        if (u > 0.1 && u < 0.7 && (!el._dust || S.clock - el._dust > 0.12)) { el._dust = S.clock; puff(X - Math.cos(ANG[k]) * 1.2, Y - Math.sin(ANG[k]) * 1.2, ANG[k]); }
        return;
      }
      if (ty === A_HEAD) {                                     // 헤더: 뛰어올라 몸이 잠깐 커짐, 팔은 위로
        put(f.rot, `rotate(${deg})`);
        put(f.lg[0], `translate(-0.3 -0.45)`); put(f.lg[1], `translate(-0.3 0.45)`);
        put(f.am[0], `translate(${(0.35 * w).toFixed(2)} ${(-1.5 - 0.35 * w).toFixed(2)}) rotate(${(-50 * w).toFixed(0)})`); put(f.am[1], `translate(${(0.35 * w).toFixed(2)} ${(1.5 + 0.35 * w).toFixed(2)}) rotate(${(50 * w).toFixed(0)})`);
        if (f.tor) put(f.tor, "rotate(0)");
        if (f.bob) put(f.bob, `scale(${(1 + 0.3 * w).toFixed(3)})`);
        return;
      }
      if (ty === A_DIVE) {                                     // 골키퍼 다이빙: 공 쪽 옆으로 몸을 던짐 (그림만 1.6m까지 옮겼다 돌아옴)
        if (!ACT_S[k]) ACT_S[k] = Math.sin(wrap(ACT_A[k] - ANG[k])) >= 0 ? 1 : -1;
        const sd = ACT_S[k], fly = u < 0.35 ? u / 0.35 : u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4, e2 = fly * fly * (3 - 2 * fly);
        const off = 1.6 * e2, nx = -Math.sin(ANG[k]) * sd * off, ny = Math.cos(ANG[k]) * sd * off;
        put(el, `translate(${(X + nx).toFixed(2)} ${(Y + ny).toFixed(2)})`);
        put(f.rot, `rotate(${deg}) scale(${(1 - 0.12 * e2).toFixed(3)} ${(1 + 0.28 * e2).toFixed(3)})`);
        const reach = (1.45 + 0.9 * e2) * sd;
        put(f.am[sd > 0 ? 1 : 0], `translate(0.25 ${reach.toFixed(2)}) rotate(${(sd * 60 * e2).toFixed(0)})`);
        put(f.am[sd > 0 ? 0 : 1], `translate(0.25 ${(sd * (0.3 + 0.5 * e2)).toFixed(2)}) rotate(${(sd * 40 * e2).toFixed(0)})`);
        put(f.lg[0], `translate(-0.2 ${(-0.52 - 0.3 * sd * e2).toFixed(2)})`); put(f.lg[1], `translate(-0.2 ${(0.52 - 0.3 * sd * e2).toFixed(2)})`);
        if (f.tor) put(f.tor, "rotate(0)");
        if (f.bob) put(f.bob, `scale(${(1 + 0.06 * e2).toFixed(3)})`);
        return;
      }
    } else if (ACT[k] && at >= DUR[ty]) { ACT[k] = 0; if (f.hd) f.hd._t = null; }
    put(f.rot, `rotate(${(ANG[k] * 57.2958).toFixed(0)})`);
    if (f.hd) put(f.hd, `rotate(${(HEAD[k] * 57.2958).toFixed(0)})`);
    // 어깨 비틀기(걸음과 반대로, 최대 10도)·서 있을 때 무게 옮기기, 달릴 때 위아래 흔들림(위에서 보면 살짝 커졌다 작아짐)
    const twist = calm ? 0 : -s1 * 10 * Math.max(0, fw) + (STAND[k] ? 3 * Math.sin(S.clock * 1.1 + k * 2.3) : 0);
    if (f.tor) put(f.tor, `rotate(${twist.toFixed(0)})`);
    if (f.bob) put(f.bob, `scale(${(1 + 0.035 * Math.abs(Math.cos(PH[k])) * amp).toFixed(3)})`);
    put(f.lg[0], `translate(${sx.toFixed(2)} ${(-0.52 - spread).toFixed(2)})`); put(f.lg[1], `translate(${(-sx).toFixed(2)} ${(0.52 + spread).toFixed(2)})`);
    put(f.am[0], `translate(${ax.toFixed(2)} ${(-ay).toFixed(2)}) rotate(${(-c * 70).toFixed(0)})`);
    put(f.am[1], `translate(${(-ax).toFixed(2)} ${ay.toFixed(2)}) rotate(${(c * 70).toFixed(0)})`);
  }
  let hasK = -1, nameK = -1, nameOff = 0; const trail = [];
  const glowEl = svg.querySelector(".btrail-glow");   // 꼬리 둘레의 옅은 빛 (§103)
  // 시각 t의 모습 (앞뒤 기록 사이를 이어서)
  function sample(t) {
    const B = S.buf;
    if (!B.length) return;
    while (S.i < B.length - 1 && B[S.i + 1][0] <= t) S.i++;
    const a = B[S.i], b = B[Math.min(S.i + 1, B.length - 1)];
    const span = b[0] - a[0], u = span > 1e-6 ? Math.min(1, Math.max(0, (t - a[0]) / span)) : 1;
    for (let k = 0; k < 4; k++) pos[k] = a[k] + (b[k] - a[k]) * u;
    // 선수: 앞뒤 기록까지 써서 곡선으로 이음 → 방향이 바뀔 때 꺾이지 않고 부드럽게 (0.1초에 2.5m 넘게 움직인 순간이동은 직선)
    const a0 = B[Math.max(0, S.i - 1)], b1 = B[Math.min(B.length - 1, S.i + 2)], u2 = u * u, u3 = u2 * u;
    for (let k = 4; k < pos.length; k++) {
      const p1 = a[k], p2 = b[k], d = p2 - p1;
      if (d > 2.5 || d < -2.5 || Math.abs(p1 - a0[k]) > 2.5 || Math.abs(b1[k] - p2) > 2.5) { pos[k] = p1 + d * u; continue; }
      const m1 = (p2 - a0[k]) * 0.5, m2 = (b1[k] - p1) * 0.5;
      pos[k] = (2 * u3 - 3 * u2 + 1) * p1 + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2 + (u3 - u2) * m2;
    }
  }

  function frame(now) {
    raf = 0;
    if (S.dead) return;
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;   // 느린 휴대폰에서도 시간은 제대로 흐르게 (음수 방지)
    const end = S.buf.length ? S.buf[S.buf.length - 1][0] : 0;
    if (!S.paused && S.clock < end) {
      S.clock = Math.min(end, S.clock + dt * S.scale * (S.slow || 1));
      sample(S.clock);
      render();
    }
    S.onTime?.(S.clock, S.clock >= end - 1e-6);
    if (!document.hidden) raf = requestAnimationFrame(frame);
  }
  function wake() {
    if (S.dead || raf || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  const onVis = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else wake(); };
  document.addEventListener("visibilitychange", onVis);

  return {
    // 새로 굴린 경기장 기록을 이어 붙임 (오래된 기록은 버림)
    load(frames, cut = false) {
      if (!frames?.length) return;
      if (cut) { S.buf = []; S.i = 0; }                                  // 후반 시작처럼 이어지지 않는 장면
      if (S.buf.length > 600) { const cut = Math.max(0, S.i - 5); S.buf = S.buf.slice(cut); S.i -= cut; }
      if (!S.buf.length) { S.clock = frames[0][0]; for (let k = 0; k < pos.length; k++) pos[k] = frames[0][k]; render(); }
      for (const f of frames) S.buf.push(f);
      if (calm) { S.clock = S.buf[S.buf.length - 1][0]; S.i = S.buf.length - 1; sample(S.clock); render(); }   // 움직임 줄이기: 끝 모습으로 바로
      wake();
    },
    // 기록을 버리고 이 모습으로 바로 (결과만 보기 등)
    jump(f) { if (!f) return; S.buf = [f]; S.i = 0; S.clock = f[0]; for (let k = 0; k < pos.length; k++) pos[k] = f[k]; render(); },
    clock: () => S.clock,
    end: () => (S.buf.length ? S.buf[S.buf.length - 1][0] : 0),
    onTime(fn) { S.onTime = fn; wake(); },
    setSlow(v) { S.slow = v; },
    pause(v) { S.paused = v; },
    setSpeed(name) { S.scale = SPEED[name] || SPEED.normal; },
    // 후반 진영 교체: 잠깐 어두워졌다가 뒤집힌 채로 나타남 (순간이동처럼 보이지 않게)
    setFlip(v) {
      if (calm) { S.flipped = v; return render(); }
      svg.style.transition = "opacity .25s"; svg.style.opacity = "0";
      setTimeout(() => { S.flipped = v; render(); svg.style.opacity = "1"; }, 260);
    },
    ball() { return [pos[1], pos[2]]; },
    destroy() { S.dead = true; cancelAnimationFrame(raf); raf = 0; document.removeEventListener("visibilitychange", onVis); },
    render,
    _state: S,
    _dots: dotEls,
    _fig: { DBG, ANG, MODE, FVX, FVY, HEAD, LX, LY, PX, PY, BACK, players, ACT, ACT_T, ACT_A, pos },   // 점검용 (tools/dev/pose-audit.mjs)
  };
}

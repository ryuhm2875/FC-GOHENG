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
  const GAP = 4.0, MAXOFF = 2.2, VMAX = 3.5, T_PUSH = 0.15, T_HOME = 0.8, T_HOLD = 0.2, T_ACC = 0.1;
  let lastSpread = 0;
  function spread(hold) {
    const now = performance.now(), dt = calm ? 1 : Math.min(0.1, Math.max(0, (now - lastSpread) / 1000)); lastSpread = now;
    if (!dt) return;
    CX.fill(0); CY.fill(0);
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      let dx = PX[i] + OX[i] - PX[j] - OX[j], dy = PY[i] + OY[i] - PY[j] - OY[j];
      const d2 = dx * dx + dy * dy; if (d2 >= GAP * GAP) continue;
      let d = Math.sqrt(d2); if (d < 1e-3) { dx = 1; dy = i < j ? 0.4 : -0.4; d = Math.hypot(dx, dy); }
      const wi = i === hold ? 0 : 1, wj = j === hold ? 0 : 1; if (!wi && !wj) continue;
      const c = (GAP - d) / (wi + wj), nx = dx / d, ny = dy / d;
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
    for (let k = 0; k < N; k++) { PX[k] = SX(pos[4 + k * 2]); PY[k] = SY(pos[5 + k * 2]); }
    spread(S.buf.length ? Math.round(S.buf[S.i][4 + N * 2] ?? -1) : -1);
    const bx0 = SX(pos[1]), by0 = SY(pos[2]), dc = S.clock - figClock; figClock = S.clock;
    for (let k = 0; k < N; k++) {
      const el = dotEls[players[k].id];
      if (!el) continue;
      const X = PX[k] + OX[k], Y = PY[k] + OY[k];
      put(el, `translate(${X.toFixed(2)} ${Y.toFixed(2)})`);
      pose(k, el, X, Y, dc, bx0, by0);
    }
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
  }
  // 위에서 본 선수의 몸 방향과 팔다리 (§111). 경기 시계 기준이라 배속·느린 화면에 맞춰 움직임
  // 속도 = 화면 위치 변화(겹침 풀기 포함), 거의 서 있으면 공 쪽을 봄. 0.5초 넘게 끊기거나 5m 넘게 튀면(후반 진영 교체 등) 새로 시작
  const LX = new Float32Array(N), LY = new Float32Array(N), FVX = new Float32Array(N), FVY = new Float32Array(N), ANG = new Float32Array(N), PH = new Float32Array(N), CEL = new Float32Array(N);
  let figClock = -1;
  const figOf = el => el._f || (el._f = { rot: el.querySelector(".fig"), lg: el.querySelectorAll(".fig .lg"), am: el.querySelectorAll(".fig .am") });
  function pose(k, el, X, Y, dc, bx, by) {
    const f = figOf(el); if (!f.rot) return;
    const jump = !(dc > 0 && dc < 0.5) || Math.abs(X - LX[k]) > 5 || Math.abs(Y - LY[k]) > 5;
    if (jump) { FVX[k] = FVY[k] = 0; if (figClock < 0 || Math.abs(X - LX[k]) > 5 || Math.abs(Y - LY[k]) > 5) ANG[k] = Math.atan2(by - Y, bx - X); }
    else { const a = Math.min(1, dc * 7); FVX[k] += ((X - LX[k]) / dc - FVX[k]) * a; FVY[k] += ((Y - LY[k]) / dc - FVY[k]) * a; }
    LX[k] = X; LY[k] = Y;
    const sp = Math.hypot(FVX[k], FVY[k]), want = sp > 0.9 ? Math.atan2(FVY[k], FVX[k]) : Math.atan2(by - Y, bx - X);
    let da = want - ANG[k]; da = Math.atan2(Math.sin(da), Math.cos(da));
    ANG[k] += jump ? 0 : da * Math.min(1, dc * (sp > 0.9 ? 6 : 3));
    PH[k] += sp * (jump ? 0 : dc) * 1.9;
    const sw = calm ? 0 : Math.sin(PH[k]) * Math.min(1, sp / 4.5);
    CEL[k] += ((el.classList.contains("cele") ? 1 : 0) - CEL[k]) * (calm ? 1 : Math.min(1, (jump ? 0.1 : dc) * 5));
    const c = CEL[k], ay = 1.45 + c * 1.05, ax = -sw * 0.45 * (1 - c);
    put(f.rot, `rotate(${(ANG[k] * 57.2958).toFixed(0)})`);
    put(f.lg[0], `translate(${(sw * 0.78).toFixed(2)} -.52)`); put(f.lg[1], `translate(${(-sw * 0.78).toFixed(2)} .52)`);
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
  };
}

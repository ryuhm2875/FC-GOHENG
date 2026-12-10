// 쿼터뷰 시험판 (§149): 위에서 본 경기장(pitch.js)은 그대로 돌리고, 그 위에 비스듬히 내려다본 그림을 canvas로 덮어 그림
// - 재생·시계·공 주인·동작(§148)은 모두 pitch.js가 정한 것을 읽기만 함 (경기 엔진과 결과는 그대로)
// - 카메라: 공을 따라 부드럽게 움직이고 가로로 약 58m가 보임. 선수는 실제보다 크게(게임처럼)
// - 켜고 끄기는 경기 화면의 '쿼터뷰' 버튼 (settings.pitchView === "iso"). 끄면 canvas를 숨기고 위에서 본 화면이 그대로 보임
const ISO_C = 0.866, ISO_S = 0.5;

export function createIsoView({ wrap, svg, pitch, players, looks }) {
  const N = players.length, F = pitch._fig, S = pitch._state;
  const cv = document.createElement("canvas");
  cv.className = "iso-cv"; cv.hidden = true; cv.setAttribute("aria-hidden", "true");
  svg.after(cv);
  const ctx = cv.getContext("2d");
  let on = false, W = 0, H = 0, dpr = 1, camX = 52.5, camY = 34, lastNow = 0;
  const css = getComputedStyle(svg);
  const col = (v, d) => (css.getPropertyValue(v).trim() || d);
  const KIT = {
    us: { shirt: col("--us", "#F07A2A"), trim: col("--us2", "#9a3f0c"), text: col("--usText", "#fff"), gk: col("--usGk", "#FFD23F"), shorts: "#1F2A44" },
    them: { shirt: col("--opp", "#2F6FD0"), trim: col("--opp2", "#173a73"), text: col("--oppText", "#fff"), gk: col("--oppGk", "#B6F04A"), shorts: "#F2F2F2" },
  };
  // 선수마다: 지난 화면 자리(속도·걸음 계산), 걸음 위상, 바라보는 쪽(0 앞, 1 뒤, 2 왼쪽, 3 오른쪽)
  const LX = new Float32Array(N).fill(NaN), LY = new Float32Array(N), VX = new Float32Array(N), VY = new Float32Array(N), PH = new Float32Array(N), FACE = new Uint8Array(N);
  const dust = [];

  function resize() {
    const r = svg.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  }
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => { if (on) { resize(); draw(); } }) : null;
  ro?.observe(svg);

  // 화면 좌표: 경기장(x 0~105, y 0~68)을 45도 돌리고 세로로 절반 (z는 높이, 미터)
  let SC = 8;
  const TX = (x, y) => W / 2 + ((x - camX) - (y - camY)) * ISO_C * SC;
  const TY = (x, y, z = 0) => H * 0.55 + ((x - camX) + (y - camY)) * ISO_S * SC - z * SC;
  const poly = pts => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(TX(x, y), TY(x, y)) : ctx.moveTo(TX(x, y), TY(x, y)))); };

  function drawPitch() {
    ctx.fillStyle = "#173d24"; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 14; i++) { poly([[i * 7.5, 0], [i * 7.5 + 7.5, 0], [i * 7.5 + 7.5, 68], [i * 7.5, 68]]); ctx.fillStyle = i % 2 ? "#3b8c48" : "#45974f"; ctx.fill(); }
    ctx.strokeStyle = "rgba(255,255,255,.82)"; ctx.lineWidth = Math.max(1, SC * 0.12); ctx.lineJoin = "round";
    const L = pts => { poly(pts); ctx.stroke(); };
    L([[0, 0], [105, 0], [105, 68], [0, 68], [0, 0]]); L([[52.5, 0], [52.5, 68]]);
    for (const s of [1, -1]) {
      const g = s > 0 ? 0 : 105, f = x => g + s * x;
      L([[g, 13.84], [f(16.5), 13.84], [f(16.5), 54.16], [g, 54.16]]); L([[g, 24.84], [f(5.5), 24.84], [f(5.5), 43.16], [g, 43.16]]);
      const arc = []; for (let a = -0.93; a <= 0.93; a += 0.1) arc.push([f(11 + 9.15 * Math.cos(a)), 34 + 9.15 * Math.sin(a)]);
      L(arc.filter(([x]) => (s > 0 ? x > 16.5 : x < 88.5)));
    }
    const c = []; for (let a = 0; a <= 6.3; a += 0.2) c.push([52.5 + 9.15 * Math.cos(a), 34 + 9.15 * Math.sin(a)]); L(c);
  }
  // 골대: 뒤쪽 그물 → (선수들) → 앞쪽 골대 기둥 순서로 그리면 깊이가 맞음. 여기서는 그물과 기둥을 함께 (골대는 경기장 양 끝이라 겹침이 적음)
  function drawGoal(gx) {
    const back = gx === 0 ? -2 : 107, y0 = 30.34, y1 = 37.66, h = 2.44;
    ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 1;
    for (let y = y0; y <= y1 + 0.01; y += 1.22) { ctx.beginPath(); ctx.moveTo(TX(gx, y), TY(gx, y, h)); ctx.lineTo(TX(back, y), TY(back, y, h * 0.6)); ctx.lineTo(TX(back, y), TY(back, y)); ctx.stroke(); }
    ctx.strokeStyle = "#fff"; ctx.lineWidth = Math.max(1.5, SC * 0.22);
    ctx.beginPath(); ctx.moveTo(TX(gx, y0), TY(gx, y0)); ctx.lineTo(TX(gx, y0), TY(gx, y0, h)); ctx.lineTo(TX(gx, y1), TY(gx, y1, h)); ctx.lineTo(TX(gx, y1), TY(gx, y1)); ctx.stroke();
  }

  const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); };
  // 서 있는 선수 하나 (발 위치 fx, fy 기준, u = 화면에서 키 비율)
  function figure(k, fx, fy, u, st) {
    const p = players[k], L = looks[k] || {}, kit = KIT[p.team], gk = p.pos === "GK";
    const skin = L.skin || "#F1C6A0", hair = L.hcol || "#2B1D14", boot = L.boot || "#111", shirt = gk ? kit.gk : kit.shirt;
    const face = st.face, step = st.step, arm = st.arm, lift = st.lift || 0, sc = (L.sc || 1) * u, wd = (L.wide || 1);
    const y0 = fy - lift * sc;
    const legW = 0.34 * sc * wd, legH = 1.05 * sc, hip = y0 - legH;
    // 다리 (옆모습이면 앞뒤로, 앞뒤 모습이면 위아래로 걸음)
    const side = face >= 2, dir = face === 3 ? 1 : -1;
    const legs = side ? [[-step * 0.55 * sc * dir, 0], [step * 0.55 * sc * dir, 0]] : [[-0.2 * sc * wd, step * 0.18 * sc], [0.2 * sc * wd - legW * 0.0, -step * 0.18 * sc]];
    if (st.kick) {   // 차는 다리 하나를 동작 방향으로 뻗음
      const kx = st.kick[0] * sc, ky = st.kick[1] * sc;
      ctx.strokeStyle = skin; ctx.lineWidth = legW * 1.05; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(fx + legs[1][0], hip + 0.1 * sc); ctx.lineTo(fx + legs[1][0] + kx * 0.8, y0 - 0.25 * sc + ky * 0.8); ctx.stroke();
      ctx.fillStyle = boot; ctx.beginPath(); ctx.ellipse(fx + legs[1][0] + kx, y0 - 0.2 * sc + ky, legW * 0.75, legW * 0.5, 0, 0, 6.283); ctx.fill();
      legs.length = 1;
    }
    for (const [lx, ly] of legs) {
      ctx.fillStyle = skin; rr(fx + lx - legW / 2, hip + ly, legW, legH * 0.62, legW / 2); ctx.fill();
      ctx.fillStyle = gk ? "#333" : kit.trim; rr(fx + lx - legW / 2, hip + ly + legH * 0.55, legW, legH * 0.3, legW / 3); ctx.fill();   // 양말
      ctx.fillStyle = boot; rr(fx + lx - legW * 0.6 + (side ? dir * legW * 0.25 : 0), y0 + ly - legW * 0.5, legW * 1.2, legW * 0.6, legW * 0.3); ctx.fill();
    }
    // 반바지·상의
    const bw = 1.0 * sc * wd, by = hip - 0.42 * sc;
    ctx.fillStyle = gk ? "#2A2A2A" : kit.shorts; rr(fx - bw / 2, by, bw, 0.55 * sc, 0.18 * sc); ctx.fill();
    const tw = 1.1 * sc * wd, th = 1.05 * sc, ty = by - th + 0.15 * sc;
    // 팔 (걸음과 반대로 흔들림, 세리머니·헤더면 위로)
    const armY = ty + 0.15 * sc, armL = 0.95 * sc, aw = 0.3 * sc;
    for (const s of [-1, 1]) {
      const up = arm === "up", out = arm === "out", sw = side ? 0 : (up || out ? 0 : step * s * 0.25 * sc);
      ctx.save(); ctx.translate(fx + s * (tw / 2 + aw * 0.15), armY + sw);
      ctx.rotate(up ? s * 2.6 : out ? s * 1.25 : s * 0.12 + (side ? step * 0.5 * s : 0));
      ctx.fillStyle = shirt; rr(-aw / 2, 0, aw, armL * 0.45, aw / 2); ctx.fill();
      ctx.fillStyle = gk ? "#EAF6FF" : skin; rr(-aw / 2 + aw * 0.05, armL * 0.4, aw * 0.9, armL * 0.6, aw / 2); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = shirt; rr(fx - tw / 2, ty, tw, th, 0.3 * sc); ctx.fill();
    ctx.strokeStyle = gk ? "rgba(0,0,0,.25)" : kit.trim; ctx.lineWidth = Math.max(1, 0.08 * sc); ctx.stroke();
    if (face === 1 && p.number != null) {   // 뒷모습: 등번호
      ctx.fillStyle = gk ? "#222" : kit.text; ctx.font = `700 ${Math.round(0.62 * sc)}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(String(p.number), fx, ty + th * 0.5);
    }
    // 머리
    const hr = 0.48 * sc, hy = ty - hr * 0.9;
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(fx, hy, hr, 0, 6.283); ctx.fill();
    ctx.fillStyle = hair; ctx.beginPath();
    if (face === 1) ctx.arc(fx, hy, hr * 1.02, 0, 6.283);                                    // 뒷머리
    else if (face === 0) { ctx.arc(fx, hy - hr * 0.1, hr * 1.02, Math.PI, 0); }              // 앞머리만
    else { ctx.arc(fx - dir * hr * 0.15, hy - hr * 0.05, hr * 1.0, face === 3 ? Math.PI * 0.6 : -Math.PI * 0.4, face === 3 ? Math.PI * 2.05 : Math.PI * 1.05); }
    ctx.fill();
    if (L.band) { ctx.strokeStyle = "#fff"; ctx.lineWidth = Math.max(1, 0.12 * sc); ctx.beginPath(); ctx.arc(fx, hy, hr * 0.98, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); }
    if (L.cap) { ctx.fillStyle = "#FFD23F"; rr(fx + (face === 2 ? -1 : 1) * tw * 0.42 - aw * 0.5, armY + 0.1 * sc, aw, 0.25 * sc, 0.06 * sc); ctx.fill(); }   // 주장 완장
  }

  function draw() {
    if (!on || !S.buf?.length) return;
    const now = performance.now(), rdt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 0; lastNow = now;
    const pos = F.pos, fl = S.flipped, X = x => (fl ? 105 - x : x), Y = y => (fl ? 68 - y : y);
    SC = W / 58;
    // 카메라: 공을 따라감 (공보다 조금 공격 방향 앞을 보며, 경기장 밖은 덜 보이게)
    const bx = X(pos[1]), by = Y(pos[2]), bz = pos[3];
    const tx = Math.max(16, Math.min(89, bx)), ty = Math.max(14, Math.min(54, by));
    const k = rdt ? 1 - Math.exp(-rdt * 2.2) : 1; camX += (tx - camX) * k; camY += (ty - camY) * k;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPitch();
    drawGoal(0); drawGoal(105);
    // 잔디 자국 (슬라이딩)
    for (let i = dust.length - 1; i >= 0; i--) { const d = dust[i], e = S.clock - d.t; if (e > 0.8 || e < 0) { dust.splice(i, 1); continue; } ctx.fillStyle = `rgba(216,199,154,${(0.55 * (1 - e / 0.8)).toFixed(2)})`; ctx.beginPath(); ctx.ellipse(TX(d.x, d.y), TY(d.x, d.y), SC * 0.9, SC * 0.4, 0, 0, 6.283); ctx.fill(); }
    // 그릴 순서: 화면에서 위쪽(먼 쪽)부터
    const hold = Math.round(S.buf[S.i]?.[4 + N * 2] ?? -1);
    const order = []; for (let i = 0; i < N; i++) order.push(i);
    const depth = i => X(pos[4 + i * 2]) + Y(pos[5 + i * 2]);
    order.sort((a, b) => depth(a) - depth(b));
    const ballDepth = bx + by;
    let ballDrawn = false;
    const u = SC * 2.1;                                     // 선수 키: 실제(1.7m)보다 크게
    const labels = [];
    for (const i of order) {
      if (!ballDrawn && depth(i) > ballDepth + 0.3) { drawBall(bx, by, bz); ballDrawn = true; }
      const x = X(pos[4 + i * 2]), y = Y(pos[5 + i * 2]);
      const fx = TX(x, y), fy = TY(x, y);
      if (fx < -40 || fx > W + 40 || fy < -60 || fy > H + 60) { LX[i] = x; LY[i] = y; continue; }
      // 속도·바라보는 쪽 (화면 기준). 거의 서 있으면 공 쪽
      if (!Number.isNaN(LX[i]) && rdt > 0) { const a = Math.min(1, rdt * 8); VX[i] += ((x - LX[i]) / rdt - VX[i]) * a; VY[i] += ((y - LY[i]) / rdt - VY[i]) * a; }
      LX[i] = x; LY[i] = y;
      const sp = Math.hypot(VX[i], VY[i]);
      let sx = (VX[i] - VY[i]) * ISO_C, sy = (VX[i] + VY[i]) * ISO_S;
      if (sp < 0.9) { sx = (bx - x - (by - y)) * ISO_C; sy = (bx - x + (by - y)) * ISO_S; }
      const nf = Math.abs(sx) > Math.abs(sy) * 1.1 ? (sx > 0 ? 3 : 2) : sy > 0 ? 0 : 1;
      if (nf !== FACE[i] && (sp > 1.4 || sp < 0.9)) FACE[i] = nf;
      PH[i] += sp * rdt * 1.9 * (pitch._state.scale || 1);
      const st = { face: FACE[i], step: Math.sin(PH[i]) * Math.min(1, sp / 4), arm: null, lift: 0 };
      // 동작 (§148)
      const ty2 = F.ACT[i], at = ty2 ? S.clock - F.ACT_T[i] : -1, DUR = [0, 0.34, 0.46, 0.38, 0.72, 0.36, 0.62];
      let rot = 0, dx = 0;
      if (ty2 && at >= 0 && at < DUR[ty2]) {
        const uu = at / DUR[ty2], w = Math.sin(Math.PI * uu), aA = fl ? F.ACT_A[i] + Math.PI : F.ACT_A[i];
        const ex = (Math.cos(aA) - Math.sin(aA)) * ISO_C, ey = (Math.cos(aA) + Math.sin(aA)) * ISO_S, en = Math.hypot(ex, ey) || 1;
        if (ty2 === 1 || ty2 === 2 || ty2 === 5) { const L2 = (ty2 === 2 ? 1.3 : ty2 === 5 ? 1.2 : 0.95) * w; st.kick = [ex / en * L2, ey / en * L2 * 0.6]; st.arm = "out"; st.step = 0; }
        if (ty2 === 3) { st.lift = 0.9 * w; st.arm = "up"; st.step = 0; }
        if (ty2 === 6) { const lie = Math.min(1, uu * 4) * (uu > 0.75 ? (1 - uu) / 0.25 : 1); rot = (ex >= 0 ? 1 : -1) * 1.25 * lie; st.step = 0; if (uu > 0.1 && uu < 0.7 && (!dust.length || S.clock - dust[dust.length - 1].t > 0.12)) dust.push({ x, y, t: S.clock }); }
        if (ty2 === 4) { const fly = uu < 0.35 ? uu / 0.35 : uu < 0.6 ? 1 : 1 - (uu - 0.6) / 0.4; rot = (ex >= 0 ? 1 : -1) * 1.35 * fly; dx = (ex >= 0 ? 1 : -1) * 1.4 * SC * fly; st.lift = 0.5 * fly; st.arm = "up"; st.step = 0; }
      }
      const el = pitch._dots?.[players[i].id];
      if (el?.classList.contains("cele")) st.arm = "up";
      // 그림자
      ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.beginPath(); ctx.ellipse(fx, fy, u * 0.55, u * 0.24, 0, 0, 6.283); ctx.fill();
      if (i === hold) { ctx.strokeStyle = "#FFE066"; ctx.lineWidth = Math.max(1.5, u * 0.08); ctx.beginPath(); ctx.ellipse(fx, fy, u * 0.75, u * 0.34, 0, 0, 6.283); ctx.stroke(); }
      if (players[i].me) { ctx.strokeStyle = "rgba(255,210,63,.9)"; ctx.lineWidth = Math.max(1.5, u * 0.1); ctx.beginPath(); ctx.ellipse(fx, fy, u * 0.9, u * 0.42, 0, 0, 6.283); ctx.stroke(); }
      ctx.save(); ctx.translate(fx + dx, fy); if (rot) ctx.rotate(rot); figure(i, 0, 0, u, st); ctx.restore();
      if (players[i].me) labels.push([fx + dx, fy - u * 3.25, "나", "#FFD23F"]);
      else if (el && (el.classList.contains("hold") || el.classList.contains("say"))) labels.push([fx + dx, fy - u * 3.15, el.querySelector(".nm")?.textContent || players[i].name || "", "#fff"]);
    }
    if (!ballDrawn) drawBall(bx, by, bz);
    // 이름표는 맨 위에
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `700 ${Math.max(11, Math.round(SC * 1.25))}px sans-serif`;
    for (const [x, y, t, c] of labels) { if (!t) continue; ctx.lineWidth = 3; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.strokeText(t, x, y); ctx.fillStyle = c; ctx.fillText(t, x, y); }
  }
  function drawBall(x, y, z) {
    const r = SC * 0.7;
    ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.beginPath(); ctx.ellipse(TX(x, y), TY(x, y), r * (1.3 - Math.min(0.5, z * 0.06)), r * 0.6, 0, 0, 6.283); ctx.fill();
    const cx = TX(x, y), cy = TY(x, y, z) - r;
    ctx.fillStyle = "#fff"; ctx.strokeStyle = "#222"; ctx.lineWidth = Math.max(1, r * 0.18);
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#222"; ctx.beginPath(); ctx.arc(cx, cy, r * 0.35, 0, 6.283); ctx.fill();
  }

  S.after = () => { if (on) draw(); };
  return {
    setOn(v) {
      on = !!v; cv.hidden = !on; svg.style.visibility = on ? "hidden" : ""; wrap.classList.toggle("iso-on", on);
      if (on) { resize(); lastNow = 0; LX.fill(NaN); const p = F.pos; camX = S.flipped ? 105 - p[1] : p[1]; camY = S.flipped ? 68 - p[2] : p[2]; draw(); }
    },
    get on() { return on; },
    destroy() { ro?.disconnect(); S.after = null; cv.remove(); svg.style.visibility = ""; },
  };
}

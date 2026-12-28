'use strict';
// Отрисовка ChessWow на canvas: доска, фигуры, события, частицы, катсцена.
(function () {
  const S = 80, W = 640;
  const LIGHT = '#eeeed2', DARK = '#769656';
  const rand = (a, b) => a + Math.random() * (b - a);

  // ---------- фигуры: векторные силуэты в единичных координатах (-0.5..0.5)
  const BASE = 'M-0.30,0.30H0.30V0.38Q0.30,0.42 0.26,0.42H-0.26Q-0.30,0.42 -0.30,0.38Z';
  const circ = (x, y, r) => `M${x - r},${y}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`;
  const QBODY = 'M-0.09,-0.16H0.09Q0.12,0.16 0.26,0.30H-0.26Q-0.12,0.16 -0.09,-0.16Z';
  const PIECE_DEF = {
    P: { shapes: ['M-0.11,-0.04L0.11,-0.04Q0.13,0.16 0.22,0.30L-0.22,0.30Q-0.13,0.16 -0.11,-0.04Z', 'M-0.16,-0.09H0.16V-0.03H-0.16Z', circ(0, -0.22, 0.125), BASE] },
    R: { shapes: ['M-0.24,-0.42H-0.14V-0.36H-0.05V-0.42H0.05V-0.36H0.14V-0.42H0.24V-0.26L0.15,-0.20L0.19,0.22L0.27,0.30H-0.27L-0.19,0.22L-0.15,-0.20L-0.24,-0.26Z', BASE] },
    B: { shapes: ['M-0.07,-0.04L0.07,-0.04Q0.11,0.18 0.25,0.30L-0.25,0.30Q-0.11,0.18 -0.07,-0.04Z', 'M-0.15,-0.09H0.15V-0.03H-0.15Z', 'M0,-0.44C0.15,-0.33 0.17,-0.19 0.10,-0.09L-0.10,-0.09C-0.17,-0.19 -0.15,-0.33 0,-0.44Z', circ(0, -0.46, 0.04), BASE], lines: ['M0.0,-0.33L0.07,-0.22'] },
    N: { shapes: ['M-0.27,0.30L-0.21,0.04Q-0.36,0.03 -0.36,-0.05Q-0.35,-0.13 -0.21,-0.20L-0.17,-0.34L-0.08,-0.27L-0.02,-0.43L0.07,-0.28Q0.28,-0.20 0.28,0.08L0.30,0.30Z', BASE], lines: ['M-0.02,-0.30Q0.12,-0.2 0.14,0.0'], dots: [[-0.15, -0.14, 0.028]] },
    Q: { shapes: [QBODY, 'M-0.22,-0.16L-0.27,-0.38L-0.13,-0.25L-0.06,-0.42L0,-0.26L0.06,-0.42L0.13,-0.25L0.27,-0.38L0.22,-0.16Z', BASE], dots: [[-0.27, -0.4, 0.035], [-0.06, -0.44, 0.035], [0.06, -0.44, 0.035], [0.27, -0.4, 0.035]] },
    K: { shapes: [QBODY, 'M-0.20,-0.14L-0.23,-0.28Q0,-0.35 0.23,-0.28L0.20,-0.14Z', 'M-0.03,-0.52H0.03V-0.46H0.10V-0.40H0.03V-0.30H-0.03V-0.40H-0.10V-0.46H-0.03Z', BASE] },
  };
  const paths = {};
  function pathsFor(kind) {
    if (!paths[kind]) {
      const d = PIECE_DEF[kind];
      paths[kind] = { shapes: d.shapes.map((s) => new Path2D(s)), lines: (d.lines || []).map((s) => new Path2D(s)), dots: d.dots || [] };
    }
    return paths[kind];
  }

  const PAL4 = { r: ['#ff9a8a', '#b3261a', '#3a0a06'], u: ['#8fb8ff', '#1f55b8', '#07183a'], y: ['#fff2a0', '#d4a800', '#4a3a00'], g: ['#a5e88f', '#2b8a1e', '#0b2a07'] };
  function drawPiece(ctx, kind, color, x, y, size, opts = {}) {
    const p = pathsFor(kind);
    const white = color === 'w';
    const pal = PAL4[color];
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    if (opts.shadow !== false) {
      ctx.fillStyle = `rgba(0,0,0,${opts.lift ? 0.22 : 0.3})`;
      ctx.beginPath();
      ctx.ellipse(opts.lift ? 0.06 : 0.02, 0.41 + (opts.lift ? 0.05 : 0), 0.33, 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.translate(0, opts.lift ? -0.07 : 0);
    const g = ctx.createLinearGradient(0, -0.45, 0, 0.42);
    if (pal) { g.addColorStop(0, pal[0]); g.addColorStop(1, pal[1]); } else if (white) { g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#cdc8b4'); } else { g.addColorStop(0, '#5a5a63'); g.addColorStop(1, '#0b0b0d'); }
    ctx.fillStyle = g;
    ctx.strokeStyle = pal ? pal[2] : white ? '#1b1b1d' : '#f4f4f4';
    ctx.lineWidth = 0.03;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const s of p.shapes) { ctx.fill(s); ctx.stroke(s); }
    ctx.lineWidth = 0.026;
    for (const l of p.lines) ctx.stroke(l);
    ctx.fillStyle = pal ? pal[2] : white ? '#1b1b1d' : '#f4f4f4';
    for (const [dx, dy, r] of p.dots) { ctx.beginPath(); ctx.arc(dx, dy, r, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }

  // ---------- примитивы
  function rrect(ctx, x, y, w, h, r, fill, stroke, lw) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); }
  }
  function circle(ctx, x, y, r, fill, stroke, lw) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); }
  }
  function line(ctx, x1, y1, x2, y2, color, lw) {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.strokeStyle = color; ctx.lineWidth = lw || 2; ctx.lineCap = 'round'; ctx.stroke();
  }
  function poly(ctx, pts, fill, stroke, lw) {
    ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); }
  }
  function ellipse(ctx, x, y, rx, ry, fill, rot) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
  }

  // ---------- объекты событий (порт из Python-версии)
  function drawWall(ctx, x, y) {
    const w = S - 10, h = S - 24, l = x - w / 2, t = y - h / 2;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 4;
    rrect(ctx, l, t, w, h, 3, '#bd1f1f'); ctx.restore();
    for (let i = 1; i < 4; i++) {
      const yy = t + (i * h) / 4;
      line(ctx, l, yy, l + w, yy, '#f0968c', 2);
      const off = i % 2 ? 0 : w / 4;
      for (let xx = l + off + w / 2; xx < l + w; xx += w / 2) line(ctx, xx, yy - h / 4, xx, yy, '#f0968c', 2);
    }
    rrect(ctx, l, t, w, h, 3, null, '#6e0a0a', 2.5);
  }
  function drawCatapult(ctx, x, y, t) {
    const gray = '#5f5f64', dark = '#2d2d32';
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
    rrect(ctx, x - 26, y - 32, 52, 64, 3, null, dark, 4); ctx.restore();
    for (let i = -2; i < 3; i++) line(ctx, x - 26, y + i * 12, x + 26, y + i * 12, gray, 3);
    line(ctx, x - 26, y - 32, x + 26, y + 32, dark, 3); line(ctx, x + 26, y - 32, x - 26, y + 32, dark, 3);
    const swing = Math.sin(t * 6) * 0.04;
    line(ctx, x, y + 20, x - 16 + swing * 30, y - 34, '#78502a', 6);
    circle(ctx, x - 16 + swing * 30, y - 36, 7, '#463c37');
    for (const dx of [-30, 30]) circle(ctx, x + dx, y + 30, 8, dark);
  }
  function drawHammer(ctx, x, y, t) {
    ctx.save(); ctx.translate(x, y + Math.sin(t * 3) * 2); ctx.rotate(-0.3);
    line(ctx, -18, 14, 12, -8, '#78502a', 6);
    poly(ctx, [[4, -20], [26, -6], [18, 6], [-4, -8]], '#46464b', '#222', 1.5);
    ctx.restore();
  }
  function drawBomb(ctx, x, y, left) {
    const blink = Math.floor(Math.max(left, 0) * (left < 1 ? 16 : 6)) % 2 === 0;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 4;
    circle(ctx, x, y + 5, 17, '#19191c'); ctx.restore();
    circle(ctx, x - 6, y - 1, 4, '#5a5a5f');
    if (blink) circle(ctx, x, y + 5, 17, null, '#e63228', 3);
    line(ctx, x + 7, y - 9, x + 15, y - 21, '#966e3c', 3);
    circle(ctx, x + 16, y - 23, 5, blink ? '#ffd23c' : '#ff781e');
  }
  function drawCar(ctx, x, y, d) {
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 5;
    rrect(ctx, x - 65, y - 28, 130, 56, 22, '#fafafa'); ctx.restore();
    rrect(ctx, x - 65, y - 28, 130, 56, 22, null, '#3c3c41', 2);
    rrect(ctx, x + d * 12 - 21, y - 22, 42, 44, 10, '#19191e');
    rrect(ctx, x - d * 44 - 12, y - 18, 24, 36, 6, '#19191e');
    for (const dx of [-38, 38]) for (const dy of [-30, 30]) rrect(ctx, x + dx - 11, y + dy - 4, 22, 8, 3, '#141414');
    circle(ctx, x + d * 62, y - 16, 4, '#ffe9a0'); circle(ctx, x + d * 62, y + 16, 4, '#ffe9a0');
  }
  function drawCorgi(ctx, x, y, d, ph) {
    const orange = '#e88228', white = '#faf5eb';
    for (const [i, off] of [-14, -6, 8, 16].entries()) line(ctx, x + d * off, y + 8, x + d * off + Math.sin(ph + i * 1.6) * 8, y + 22, orange, 5);
    ellipse(ctx, x, y, 26, 14, orange);
    ellipse(ctx, x, y + 7, 18, 6, white);
    const hx = x + d * 28;
    circle(ctx, hx, y - 12, 13, orange); circle(ctx, hx + d * 5, y - 8, 7, white);
    poly(ctx, [[hx - 8, y - 22], [hx - 2, y - 36], [hx + 4, y - 22]], orange);
    poly(ctx, [[hx + 2, y - 22], [hx + 10, y - 34], [hx + 14, y - 20]], orange);
    circle(ctx, hx + d * 9, y - 14, 2, '#141414'); circle(ctx, hx + d * 12, y - 8, 3, '#141414');
  }
  function drawGun(ctx, g, sx, sy, tx, ty) {
    let d, start;
    if (g.self) { d = [-1, 0]; start = [sx + 52, sy - 16]; } else {
      const a = Math.atan2(ty - sy, tx - sx); d = [Math.cos(a), Math.sin(a)]; start = [sx + d[0] * 16, sy + d[1] * 16 - 4];
    }
    const end = [start[0] + d[0] * 40, start[1] + d[1] * 40];
    line(ctx, start[0] - d[0] * 18, start[1] - d[1] * 18, start[0], start[1], '#6e4628', 9);
    line(ctx, start[0], start[1], end[0], end[1], '#19191c', 7);
    const fired = g.age - 0.7;
    if (fired < 0) {
      if (!g.self && Math.floor(g.age * 10) % 2 === 0) line(ctx, end[0], end[1], tx, ty, 'rgba(230,60,60,.8)', 1.5);
    } else {
      if (fired < 0.15) { circle(ctx, end[0], end[1], 16, '#ff961e'); circle(ctx, end[0], end[1], 8, '#fff5c8'); }
      if (fired < 0.12 && !g.self) line(ctx, end[0], end[1], tx, ty, '#fff078', 3);
    }
  }

  // ---------- сцена-катсцена: проигравший вдали, победитель с дробовиком
  function drawRoom(ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, 420); g.addColorStop(0, '#efeae2'); g.addColorStop(1, '#dcd6cc');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, W);
    rrect(ctx, 60, 50, 200, 260, 0, '#f6f6f4'); rrect(ctx, 60, 50, 200, 260, 0, null, '#c8c4be', 6);
    line(ctx, 160, 50, 160, 310, '#c8c4be', 4);
    line(ctx, 400, 0, 400, 70, '#1e1e1e', 3);
    poly(ctx, [[370, 92], [430, 92], [418, 70], [382, 70]], '#232326'); ellipse(ctx, 400, 92, 30, 8, '#232326');
    rrect(ctx, 330, 330, 250, 12, 0, '#be966e');
    for (const lx of [345, 560]) rrect(ctx, lx, 342, 8, 70, 0, '#aa825a');
  }
  function drawFloor(ctx) {
    const hz = 400;
    ctx.fillStyle = LIGHT; ctx.fillRect(0, hz, W, W - hz);
    const rows = 9;
    for (let k = 0; k < rows; k++) {
      const t0 = Math.pow(k / rows, 1.6), t1 = Math.pow((k + 1) / rows, 1.6);
      const y0 = hz + (W - hz) * t0, y1 = hz + (W - hz) * t1, w0 = 40 + 140 * t0, w1 = 40 + 140 * t1;
      for (let j = -9; j < 9; j++) if ((j + k) % 2) poly(ctx, [[W / 2 + j * w0, y0], [W / 2 + (j + 1) * w0, y0], [W / 2 + (j + 1) * w1, y1], [W / 2 + j * w1, y1]], DARK);
    }
  }
  function drawShowdown(ctx, t, winner) {
    const loser = winner === 'w' ? 'b' : 'w';
    ctx.save();
    if (t > 2.6 && t < 2.9) ctx.translate(rand(-6, 6), rand(-6, 6));
    drawRoom(ctx); drawFloor(ctx);
    const k = Math.min(1, t / 2.6), size = 52 + 40 * k, tip = Math.max(0, t - 2.85);
    ctx.save();
    ctx.translate(300 + 30 * k, 392 + 40 * k + Math.min(tip, 0.3) * 40);
    ctx.rotate((Math.min(90, tip * 420) * Math.PI / 180) * (loser === 'w' ? 1 : -1));
    drawPiece(ctx, 'K', loser, 0, 0, size * 1.6);
    ctx.restore();
    const recoil = t > 2.6 ? 16 * Math.max(0, 1 - (t - 2.6) * 6) : 0;
    drawPiece(ctx, 'K', winner, 510, 560 + recoil, 520, { shadow: false });
    poly(ctx, [[560, 560 + recoil], [60, 505], [58, 488], [560, 520 + recoil]], '#1e1e22');
    poly(ctx, [[560, 560 + recoil], [640, 600 + recoil], [640, 650 + recoil], [520, 610 + recoil]], '#5a3c28');
    if (t > 2.6 && t < 2.85) { circle(ctx, 60, 500, 60, '#ff961e'); circle(ctx, 60, 500, 38, '#ffdc50'); circle(ctx, 60, 500, 20, '#fffff0'); }
    ctx.restore();
  }
  function drawWin(ctx, t, winner) {
    const sq = 213, off = (t * 20) % (sq * 2);
    for (let r = -1; r < 4; r++) for (let c = -1; c < 5; c++) { ctx.fillStyle = (r + c) % 2 === 0 ? LIGHT : DARK; ctx.fillRect(c * sq - (off % sq), r * sq - 10, sq + 1, sq + 1); }
    const txt = winner === 'w' ? 'WHITE WINS' : winner === 'b' ? 'BLACK WINS' : 'DRAW';
    ctx.font = "bold 58px 'Courier New', monospace"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#000'; for (const [dx, dy] of [[-3, 0], [3, 0], [0, -3], [0, 3], [3, 3]]) ctx.fillText(txt, W / 2 + dx, 70 + dy);
    ctx.fillStyle = '#fafafa'; ctx.fillText(txt, W / 2, 70);
    if (winner) drawPiece(ctx, 'K', winner, W / 2, 380 + Math.sin(t * 3) * 10, 400);
  }


  // ---------- новые объекты: самолёт, метеорит, молния, НЛО, значки
  function drawPlane(ctx, x, y, d, t) {
    ctx.save(); ctx.translate(x, y); ctx.scale(d, 1);
    ctx.save(); ctx.globalAlpha = 0.22; ctx.translate(14, 46); ctx.scale(1, 0.5); ellipse(ctx, 0, 0, 70, 14, '#000'); ctx.restore();
    poly(ctx, [[-52, -4], [-78, -26], [-62, -26], [-34, -8]], '#6b7480', '#2b3038', 2);        // хвостовой стабилизатор
    ellipse(ctx, 0, 0, 62, 15, '#9aa5b3'); ctx.beginPath(); ctx.ellipse(0, 0, 62, 15, 0, 0, Math.PI * 2); ctx.strokeStyle = '#2b3038'; ctx.lineWidth = 2.5; ctx.stroke();
    poly(ctx, [[-6, 4], [-30, 44], [-12, 44], [22, 6]], '#7d8896', '#2b3038', 2);              // крыло
    poly(ctx, [[-6, -4], [-30, -40], [-12, -40], [22, -6]], '#8b95a3', '#2b3038', 2);
    ellipse(ctx, 26, -5, 16, 7, '#7fd0ff'); ellipse(ctx, 22, -7, 6, 3, 'rgba(255,255,255,.7)');  // кабина
    circle(ctx, -40, 0, 4, '#e63228'); circle(ctx, 20, 12, 3, '#ffd23c');
    ctx.save(); ctx.globalAlpha = 0.35; ellipse(ctx, 66, 0, 5, 24 + Math.sin(t * 90) * 3, '#fff'); ctx.restore();   // винт
    ctx.restore();
  }
  function drawFallingBomb(ctx, x, y, k) {   // k: 1 → высоко, 0 → земля
    const h = k * 260, rot = (1 - k) * 0.2;
    ctx.save(); ctx.globalAlpha = 0.25 + 0.2 * (1 - k); ellipse(ctx, x, y + 4, 12 * (1 - k * 0.5), 6 * (1 - k * 0.5), '#000'); ctx.restore();
    ctx.save(); ctx.translate(x, y - h); ctx.rotate(rot);
    ellipse(ctx, 0, 0, 7, 14, '#2d3138'); poly(ctx, [[-7, -12], [-12, -22], [-3, -16]], '#e63228'); poly(ctx, [[7, -12], [12, -22], [3, -16]], '#e63228');
    ellipse(ctx, -2, 3, 2, 6, 'rgba(255,255,255,.25)'); ctx.restore();
    if (k > 0.05) { ctx.save(); ctx.globalAlpha = 0.25; line(ctx, x, y - h - 16, x, y - h - 16 - 50, '#fff', 3); ctx.restore(); }
  }
  function drawCrosshair(ctx, x, y, r, k, col) {
    const pulse = 0.6 + 0.4 * Math.sin(k * 30);
    ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = 0.45 + 0.4 * pulse; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r * (0.25 + 0.75 * k), 0, Math.PI * 2); ctx.stroke();
    line(ctx, x - r - 8, y, x - r * 0.5, y, col, 3); line(ctx, x + r * 0.5, y, x + r + 8, y, col, 3);
    line(ctx, x, y - r - 8, x, y - r * 0.5, col, 3); line(ctx, x, y + r * 0.5, x, y + r + 8, col, 3);
    ctx.restore();
  }
  function drawMeteor(ctx, x, y, k) {
    const h = k * 620, ox = k * 260;
    ctx.save();
    const tail = ctx.createLinearGradient(x + ox, y - h, x + ox * 2.4, y - h * 2.4);
    tail.addColorStop(0, 'rgba(255,170,40,.9)'); tail.addColorStop(1, 'rgba(255,80,20,0)');
    ctx.strokeStyle = tail; ctx.lineWidth = 34; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x + ox, y - h); ctx.lineTo(x + ox * 2.4, y - h * 2.4); ctx.stroke();
    circle(ctx, x + ox, y - h, 34, '#5b3a22'); circle(ctx, x + ox - 8, y - h - 8, 14, '#8a5a34'); circle(ctx, x + ox, y - h, 34, null, '#ff9a2a', 4);
    ctx.restore();
  }
  function drawBolt(ctx, pts, a) {
    ctx.save(); ctx.globalAlpha = a; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const [w, c] of [[16, 'rgba(120,170,255,.35)'], [7, '#bcd8ff'], [3, '#fff']]) {
      ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    }
    ctx.restore();
  }
  function drawUfo(ctx, x, y, t, beam) {
    ctx.save(); ctx.translate(x, y);
    if (beam > 0) {
      const g = ctx.createLinearGradient(0, 8, 0, 90); g.addColorStop(0, `rgba(160,255,200,${0.55 * beam})`); g.addColorStop(1, 'rgba(160,255,200,0)');
      poly(ctx, [[-14, 8], [14, 8], [44 * beam + 8, 92], [-44 * beam - 8, 92]], g);
    }
    ellipse(ctx, 0, -8, 18, 14, 'rgba(150,230,255,.85)');
    ellipse(ctx, 0, 4, 46, 13, '#aeb8c6'); ctx.beginPath(); ctx.ellipse(0, 4, 46, 13, 0, 0, Math.PI * 2); ctx.strokeStyle = '#4b5463'; ctx.lineWidth = 2.5; ctx.stroke();
    for (let i = -2; i <= 2; i++) circle(ctx, i * 16, 6 + Math.abs(i) * 0.8, 3.2, Math.floor(t * 8 + i) % 2 ? '#ffe45a' : '#ff6a5a');
    ctx.restore();
  }
  function diamond(ctx, x, y, r, col) {
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.7, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.7, y); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
  }
  function badge(ctx, x, y, text, col, k) {   // k: 0..1 возраст
    const pop = k < 0.12 ? k / 0.12 : 1, sc = 0.5 + 0.7 * Math.sin(pop * Math.PI * 0.5) + (k < 0.2 ? 0.2 * Math.sin(k / 0.2 * Math.PI) : 0);
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc); ctx.globalAlpha = k > 0.8 ? (1 - k) / 0.2 : 1;
    circle(ctx, 0, 0, 17, col, '#fff', 3);
    ctx.font = "900 19px 'Segoe UI', Arial, sans-serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(text, 0, 1);
    ctx.restore();
  }

  const STICKER_ICON = { skull: '💀', clown: '🤡', f: '🇫', fire: '🔥', clap: '👏' };
  function drawTurret(ctx, x, y, owner, t) {
    const col = owner === 'w' ? '#8fd14f' : '#c58bff';
    ctx.save(); ctx.translate(x, y);
    ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
    rrect(ctx, -22, -18, 44, 36, 10, '#363b42', '#17191d', 2.5);
    ctx.restore();
    ctx.save(); ctx.translate(x, y);
    ctx.rotate(Math.sin(t * 1.4) * 0.45);
    rrect(ctx, -6, -6, 30, 12, 4, '#23272e', '#0d0f12', 2);
    circle(ctx, 22, 0, 4, col);
    ctx.restore();
    circle(ctx, x, y, 11, '#505761', col, 2.5);
    circle(ctx, x, y, 4, col);
  }
  function drawBossPiece(ctx, x, y, hp, t) {
    ctx.save(); ctx.translate(x, y);
    const pulse = 1 + 0.08 * Math.sin(t * 7);
    ctx.scale(pulse, pulse);
    circle(ctx, 0, 2, S * 0.48, 'rgba(255,40,60,.28)', '#ff3b54', 3.5);
    ctx.restore();
    ctx.save();
    const p = pathsFor('N');
    ctx.translate(x, y);
    ctx.scale(S * 1.12, S * 1.12);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.beginPath(); ctx.ellipse(0.02, 0.41, 0.36, 0.08, 0, 0, Math.PI * 2); ctx.fill();
    const g = ctx.createLinearGradient(0, -0.45, 0, 0.42);
    g.addColorStop(0, '#4e5563'); g.addColorStop(0.5, '#1d1f26'); g.addColorStop(1, '#3d0814');
    ctx.fillStyle = g; ctx.strokeStyle = '#ff4d63'; ctx.lineWidth = 0.036; ctx.lineJoin = 'round';
    for (const s of p.shapes) { ctx.fill(s); ctx.stroke(s); }
    for (const l of p.lines) ctx.stroke(l);
    ctx.fillStyle = '#ff334d';
    ctx.beginPath(); ctx.arc(-0.14, -0.14, 0.045, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    for (let i = 0; i < 2; i++) {
      circle(ctx, x - 9 + i * 18, y - S * 0.42, 6, i < hp ? '#ff3b54' : '#2a161a', '#fff', 1.8);
    }
  }
  function drawGravArrow(ctx, dir, t) {
    const cx = W / 2, cy = W / 2;
    const ang = dir === 'right' ? 0 : dir === 'down' ? Math.PI / 2 : dir === 'left' ? Math.PI : -Math.PI / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    const shift = Math.sin(t * 14) * 18;
    ctx.globalAlpha = 0.72;
    for (const off of [-120, 0, 120]) {
      ctx.save(); ctx.translate(off + shift, 0);
      poly(ctx, [[-26, -34], [28, 0], [-26, 34], [-10, 0]], '#ffd23c', '#000', 4);
      ctx.restore();
    }
    ctx.restore();
  }

  // ---------- Renderer
  class Renderer {
    constructor(canvas) {
      this.canvas = canvas; this.ctx = canvas.getContext('2d');
      this.flip = false; this.pieces = new Map();
      this.obst = []; this.items = []; this.cars = []; this.corgis = []; this.shots = []; this.guns = []; this.bombs = [];
      this.planes = []; this.strikes = []; this.frozen = []; this.stars = []; this.shields = []; this.mines = []; this.fx = null; this.initFx();
      this.parts = []; this.last = null; this.selected = null; this.hints = []; this.turn = 'w';
      this.t = 0; this.shake = 0; this.mode = 'board'; this.sceneT = 0; this.winner = null; this.onSound = () => {}; this.onRate = () => {}; this.onSceneDone = null;
      this.spellTargets = []; this.spellColor = '#ff6a4d'; this.totems = { w: false, b: false };
      this.spellHoverRow = null; this.spellAoe = null;
      this.trojans = []; this.grav = null; this.bo = 0; this.rv = 0; this.lv = 0; this.bossHp = 0;
      this.darkCv = document.createElement('canvas'); this.darkCv.width = W; this.darkCv.height = W;
      this.darkCtx = this.darkCv.getContext('2d');
      this.resize();
    }
    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const css = this.canvas.clientWidth || W;
      this.canvas.width = this.canvas.height = Math.round(css * dpr);
      this.scale = (css * dpr) / W;
    }
    initFx() {
      this.fx = { texts: [], rings: [], trails: [], decals: [], badges: [], bolts: [], ufos: [], tornados: [], navy: null, boats: [], chutes: [], banner: null, flash: 0, flashCol: '#fff', pulse: 0, slow: 0, lasers: [], chains: [], drones: [], stickers: [] };
    }
    ring(x, y, r, col, life, lw) { this.fx.rings.push({ x, y, r, col, life, max: life, lw: lw || 5 }); }
    float(x, y, text, col, size) { this.fx.texts.push({ x, y, text, col, size: size || 22, life: 1.3, max: 1.3 }); }
    banner(text, col) { this.fx.banner = { text, col, life: 2.0, max: 2.0 }; }
    flash(col, a) { this.fx.flash = a; this.fx.flashCol = col; }
    reset(color) {
      this.flip = color === 'b'; this.pieces.clear();
      this.obst = []; this.items = []; this.cars = []; this.corgis = []; this.shots = []; this.guns = []; this.bombs = [];
      this.parts = []; this.last = null; this.selected = null; this.hints = []; this.mode = 'board'; this.winner = null; this.turn = 'w';
      this.planes = []; this.strikes = []; this.initFx();
      this.spellTargets = []; this.totems = { w: false, b: false };
      this.spellHoverRow = null; this.spellAoe = null;
      this.trojans = []; this.grav = null; this.bo = 0; this.rv = 0; this.lv = 0; this.bossHp = 0;
    }
    X(u) { return this.flip ? W - u * S : u * S; }
    Y(u) { return this.flip ? W - u * S : u * S; }
    squareAt(px, py) { // px,py в логических координатах 0..640
      let c = Math.floor(px / S), r = Math.floor(py / S);
      if (this.flip) { c = 7 - c; r = 7 - r; }
      return c >= 0 && c < 8 && r >= 0 && r < 8 ? [r, c] : null;
    }
    burst(x, y, n, colors, speed, size) {
      for (let i = 0; i < n; i++) {
        const a = rand(0, Math.PI * 2), v = rand(speed * 0.2, speed);
        this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.35, 0.9), max: 0.9, c: colors[Math.floor(Math.random() * colors.length)], s: rand(size * 0.5, size) });
      }
    }
    applySnap(m) {
      this.turn = m.turn;
      const seen = new Set();
      for (const [id, r, c, color, kind, rev, kills, berserk, bossHp] of m.p) {
        seen.add(id);
        let p = this.pieces.get(id);
        const tx = this.X(c + 0.5), ty = this.Y(r + 0.5);
        if (!p) { p = { id, x: tx, y: ty }; this.pieces.set(id, p); }
        if (p.kind && p.kind !== kind) this.burst(tx, ty, 14, ['#ffd23c', '#fff6b0'], 160, 4);
        Object.assign(p, { color, kind, r, c, tx, ty, revived: !!rev, kills: kills || 0, berserk: !!berserk, bossHp: bossHp || 0 });
      }
      for (const id of [...this.pieces.keys()]) if (!seen.has(id)) this.pieces.delete(id);
      this.obst = m.o.map(([r, c, type, owner, elec]) => ({ r, c, type, owner: owner || '', elec: !!elec }));
      this.trojans = m.trojans || [];
      this.grav = m.grav || null;
      this.bo = m.bo || 0;
      this.rv = m.rv || 0;
      this.lv = m.lv || 0;
      this.bossHp = m.bossHp || 0;
      this.items = m.i.map(([r, c]) => ({ r, c }));
      this.cars = m.c.map(([x, row, d]) => ({ x, row, d }));
      this.corgis = m.d.map(([x, row, d, ph]) => ({ x, row, d, ph }));
      this.shots = m.s.map(([sx, sy, id, t]) => ({ sx, sy, id, t }));
      this.guns = m.g.map(([sid, tid, age, tx, ty]) => ({ sid, tid, age, tx, ty, self: sid === tid }));
      this.bombs = m.b.map(([r, c, left]) => ({ r, c, left }));
      this.frozen = (m.z || []).map(([r, c, left]) => ({ r, c, left }));
      this.stars = (m.y || []).map(([r, c]) => ({ r, c }));
      this.shields = (m.h || []).map(([r, c, left]) => ({ r, c, left }));
      this.mines = (m.m || []).map(([r, c]) => ({ r, c }));
      this.planes = (m.a || []).map(([x, row, d]) => ({ x, row, d }));
      this.strikes = (m.k || []).map(([type, r, c, left, total]) => ({ type, r, c, left, total }));
      this.totems = m.tot || { w: false, b: false };
      for (const e of m.ev || []) this.event(e);
    }
    event(e) {
      const [kind] = e, fx = this.fx;
      if (kind === 'move') {
        this.last = { fr: Math.floor(e[1]), fc: Math.floor(e[2]), tr: Math.floor(e[3]), tc: Math.floor(e[4]) };
        const x1 = this.X(e[2]), y1 = this.Y(e[1]), x2 = this.X(e[4]), y2 = this.Y(e[3]);
        fx.trails.push({ x1, y1, x2, y2, life: 0.45, max: 0.45, cap: !!e[5] });
        if (e[5]) { this.ring(x2, y2, 52, 'rgba(255,255,255,.9)', 0.4, 4); this.shake = Math.max(this.shake, 0.1); }
        this.onSound(e[5] ? 'capture' : 'move');
      } else if (kind === 'kill') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.burst(x, y, 18, e[3] === 'w' ? ['#fff', '#ddd', '#bbb'] : ['#222', '#444', '#666'], 240, 5);
        if (e[4] === 'Q' || e[4] === 'R') { this.burst(x, y, 14, ['#ffd23c', '#fff6b0'], 320, 4); this.ring(x, y, 70, 'rgba(255,210,60,.9)', 0.5, 5); }
        this.onSound('kill');
      } else if (kind === 'boom') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.burst(x, y, 60, ['#ff8c1e', '#ffdc50', '#5a5a5a', '#e63c1e'], 420, 8); this.shake = 0.35; this.onSound('boom');
        this.ring(x, y, 120, 'rgba(255,170,60,.9)', 0.5, 7); fx.decals.push({ x, y, r: 60, life: 6, max: 6 });
      } else if (kind === 'gun') { this.shake = 0.18; this.onSound('gun'); }
      else if (kind === 'portal') {
        for (const [x, y] of [[e[1], e[2]], [e[3], e[4]]]) { this.burst(this.X(x), this.Y(y), 16, ['#a05bff', '#6ad0ff', '#fff'], 200, 5); this.ring(this.X(x), this.Y(y), 56, 'rgba(160,100,255,.9)', 0.55, 5); }
        this.onSound('portal');
      } else if (kind === 'upgrade') {
        const x = this.X(e[1]), y = this.Y(e[2]); this.ring(x, y, 60, 'rgba(255,225,80,.95)', 0.6, 5); this.burst(x, y, 20, ['#ffd23c', '#fff6b0'], 220, 5); this.onSound('upgrade');
      }
      else if (kind === 'car') this.onSound('car');
      else if (kind === 'catapult') this.onSound('catapult');
      else if (kind === 'timeout') { this.onSound('timeout'); this.banner('⏱ Время вышло — случайный ход!', '#ff8a5c'); }
      else if (kind === 'plane') { this.banner('✈ ВОЗДУШНЫЙ УДАР!', '#ff6a4d'); this.onSound('plane'); }
      else if (kind === 'warn') {
        if (e[3] === 'meteor') { this.banner('☄ МЕТЕОРИТ!', '#ffa23a'); this.onSound('whistle'); } else this.onSound('charge');
      }
      else if (kind === 'hit') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.burst(x, y, 34, ['#ff8c1e', '#ffdc50', '#5a5a5a'], 320, 6); this.ring(x, y, 70, 'rgba(255,170,60,.9)', 0.4, 5); this.shake = Math.max(this.shake, 0.2);
        fx.decals.push({ x, y, r: 34, life: 5, max: 5 }); this.onSound('hit');
      } else if (kind === 'meteor') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.burst(x, y, 110, ['#ff8c1e', '#ffdc50', '#5a3a22', '#e63c1e', '#fff'], 620, 10); this.shake = 0.7;
        this.ring(x, y, 200, 'rgba(255,200,80,.95)', 0.7, 10); this.ring(x, y, 130, 'rgba(255,255,255,.9)', 0.5, 6);
        this.flash('#ffd9a0', 0.55); fx.decals.push({ x, y, r: 100, life: 8, max: 8 }); this.onSound('meteor');
      } else if (kind === 'bolt') {
        const x = this.X(e[1]), y = this.Y(e[2]), pts = [[x + rand(-40, 40), -10]];
        for (let i = 1; i < 7; i++) pts.push([x + rand(-30, 30) * (1 - i / 7), -10 + (y + 10) * i / 7]);
        pts.push([x, y]); fx.bolts.push({ pts, life: 0.3, max: 0.3 });
        this.burst(x, y, 30, ['#bcd8ff', '#fff', '#7aa8ff'], 380, 4); this.ring(x, y, 80, 'rgba(160,200,255,.95)', 0.45, 6);
        this.flash('#cfe2ff', 0.45); this.shake = Math.max(this.shake, 0.25); this.onSound('thunder');
      } else if (kind === 'ufo') {
        const x1 = this.X(e[1]), y1 = this.Y(e[2]), x2 = this.X(e[3]), y2 = this.Y(e[4]);
        const q = [...this.pieces.values()].find((p) => p.tx === x2 && p.ty === y2);
        let ghost = null;
        if (q) { ghost = { kind: q.kind, color: q.color }; q.x = x2; q.y = y2; q.hideUntil = this.t + 1.15; }
        fx.ufos.push({ x1, y1, x2, y2, t: 0, dur: 1.9, ghost });
        this.onSound('ufo');
      } else if (kind === 'rate') {
        const x = this.X(e[1]), y = this.Y(e[2]), code = e[4], who = e[3];
        const phrase = (window.CW.funny ? window.CW.funny(code) : '');
        this.onRate({ color: who, code, fr: e[5], fc: e[6], tr: e[7], tc: e[8], kind: e[9], cap: !!e[10], phrase });
        const col = { best: '#7fc241', good: '#9aa88a', inaccuracy: '#e0b02e', mistake: '#ee8a2c', great: '#9cf27a', brilliant: '#6ff3ff', blunder: '#ff7a6a' }[code];
        if (code === 'brilliant') this.event(['brilliant', e[1], e[2], who, 2]);
        else if (code === 'great') this.event(['brilliant', e[1], e[2], who, 1]);
        else if (code === 'blunder') this.event(['blunder', e[1], e[2], who]);
        else {
          const sym = { best: '★', good: '✓', inaccuracy: '?!', mistake: '?' }[code];
          fx.badges.push({ x: x + 26, y: y - 26, text: sym, col, life: 1.4, max: 1.4 });
          if (code !== 'good') this.ring(x, y, 48, col, 0.4, 3);
        }
        if (phrase) this.float(x, y - (code === 'brilliant' || code === 'blunder' ? 84 : 54), phrase, col, code === 'good' ? 15 : 17);
      } else if (kind === 'freeze') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.burst(x, y, 26, ['#bfeaff', '#fff', '#7cc8f0'], 260, 5); this.ring(x, y, 70, 'rgba(150,220,255,.95)', 0.6, 5);
        this.float(x, y - 50, 'ЗАМОРОЗКА ❄', '#bfeaff', 20); this.flash('#bfeaff', 0.25); this.onSound('freeze');
      } else if (kind === 'defect') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.ring(x, y, 64, 'rgba(190,110,255,.95)', 0.7, 6); this.burst(x, y, 24, ['#c58bff', '#fff', '#ff7ad9'], 260, 5);
        this.float(x, y - 52, 'ПЕРЕБЕЖЧИК!', '#d9a6ff', 22); this.banner('🕵 Фигура сменила сторону!', '#c58bff'); this.onSound('defect');
      } else if (kind === 'tornado') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        fx.tornados.push({ x, y, life: 1.6, max: 1.6 }); this.banner('🌪 ТОРНАДО!', '#9fd0e8'); this.shake = Math.max(this.shake, 0.4); this.onSound('tornado');
      } else if (kind === 'starspawn') {
        const x = this.X(e[1]), y = this.Y(e[2]); this.ring(x, y, 50, 'rgba(255,225,80,.95)', 0.6, 4); this.burst(x, y, 12, ['#ffd23c', '#fff6b0'], 160, 4); this.onSound('sparkle');
      } else if (kind === 'star') {
        const x = this.X(e[1]), y = this.Y(e[2]); this.burst(x, y, 30, ['#ffd23c', '#fff6b0', '#fff'], 340, 6); this.ring(x, y, 90, 'rgba(255,225,80,.95)', 0.6, 6);
        this.float(x, y - 50, '⭐ ХОД ЕЩЁ РАЗ!', '#ffe45a', 22); this.onSound('bonus');
      } else if (kind === 'normandy') {
        fx.navy = { life: 5.6, max: 5.6 }; this.banner('⚓ ВЫСАДКА В НОРМАНДИИ!', '#9fd0e8'); this.shake = Math.max(this.shake, 0.3); this.onSound('horn');
      } else if (kind === 'shellwarn') {
        this.onSound('naval');
      } else if (kind === 'land') {
        const x = this.X(e[1]), y = this.Y(e[2]), top = (e[3] === 'w') === !!this.flip, sx = x + rand(-30, 30), sy = top ? -50 : W + 50;
        const q = [...this.pieces.values()].find((p) => p.tx === x && p.ty === y);
        if (q) q.hideUntil = this.t + 1.25;
        fx.boats.push({ sx, sy, x, y, t: 0, dur: 1.5, top }); this.onSound('whoosh');
      } else if (kind === 'streak') {
        const x = this.X(e[1]), y = this.Y(e[2]); this.ring(x, y, 90, 'rgba(255,150,50,.95)', 0.8, 7); this.burst(x, y, 34, ['#ffb347', '#ff6a3c', '#ffe08a'], 340, 6);
        this.banner('🔥 СЕРИЯ ХОРОШИХ ХОДОВ — король под щитом!', '#ffb347'); this.flash('#ffb347', 0.3); this.onSound('bonus');
      } else if (kind === 'shield') {
        const x = this.X(e[1]), y = this.Y(e[2]); this.ring(x, y, 64, 'rgba(110,220,255,.95)', 0.6, 5); this.float(x, y - 50, '🛡 ЩИТ', '#9be8ff', 20); this.onSound('shield');
      } else if (kind === 'shieldhit') {
        const x = this.X(e[1]), y = this.Y(e[2]); this.ring(x, y, 56, 'rgba(110,220,255,.95)', 0.35, 6); this.burst(x, y, 12, ['#9be8ff', '#fff'], 220, 4); this.onSound('clang');
      } else if (kind === 'paradrop') {
        const x = this.X(e[1]), y = this.Y(e[2]); fx.chutes.push({ x, y, life: 1.0, max: 1.0 });
        this.float(x, y - 56, '🪂 ДЕСАНТ!', '#ffe58a', 20); this.onSound('whoosh');
      } else if (kind === 'evolve') {
        const x = this.X(e[1]), y = this.Y(e[2]); this.burst(x, y, 30, ['#ffd23c', '#7dff7a', '#7ad9ff', '#ff7ad9'], 300, 5); this.ring(x, y, 70, 'rgba(255,225,80,.95)', 0.6, 5);
        this.float(x, y - 54, '🧬 ЭВОЛЮЦИЯ!', '#b6ff8a', 20); this.onSound('upgrade');
      } else if (kind === 'minespawn') {
        const x = this.X(e[1]), y = this.Y(e[2]); this.ring(x, y, 40, 'rgba(255,90,70,.9)', 0.5, 4); this.onSound('click');
      } else if (kind === 'timewarp') {
        this.banner('⏳ СБОЙ ВРЕМЕНИ — ход переходит!', '#7ad9ff'); this.flash('#7ad9ff', 0.3); this.onSound('warp');
      } else if (kind === 'bonus') { /* звук уже сыгран */ }
      else if (kind === 'party') {
        this.banner('🎉 ДИСКОТЕКА!', '#ff7ad9'); this.flash('#ff9bf0', 0.3); this.onSound('party');
        for (let i = 0; i < 90; i++) this.parts.push({ x: rand(0, W), y: rand(-60, 20), vx: rand(-40, 40), vy: rand(120, 300), life: rand(1.2, 2.2), max: 2.2, c: ['#ff5a8a', '#ffd23c', '#5ad1ff', '#8fe24f', '#c58bff'][i % 5], s: rand(4, 8), dia: true });
      } else if (kind === 'blunder') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.ring(x, y, 60, 'rgba(255,70,60,.95)', 0.7, 6); this.ring(x, y, 120, 'rgba(255,70,60,.6)', 1, 4);
        for (let i = 0; i < 22; i++) { const a = rand(0, Math.PI * 2), v = rand(100, 340); this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.6, 1.1), max: 1.1, c: ['#ff5a4a', '#ffb0a0', '#7a1f18'][i % 3], s: rand(5, 10), dia: true }); }
        fx.badges.push({ x: x + 26, y: y - 26, text: '??', col: '#d6342a', life: 2.2, max: 2.2 });
        this.float(x, y - 54, 'ЗЕВОК!', '#ff7a6a', 26); this.flash('#ff6a5a', 0.35); this.shake = Math.max(this.shake, 0.3);
        this.onSound('blunder');
      } else if (kind === 'brilliant') {
        const x = this.X(e[1]), y = this.Y(e[2]), lvl = e[4];
        if (lvl === 2) {
          this.ring(x, y, 60, 'rgba(60,230,255,.95)', 0.7, 6); this.ring(x, y, 110, 'rgba(60,230,255,.7)', 0.95, 4); this.ring(x, y, 170, 'rgba(255,255,255,.5)', 1.2, 3);
          for (let i = 0; i < 26; i++) { const a = rand(0, Math.PI * 2), v = rand(120, 420); this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.6, 1.2), max: 1.2, c: ['#6ff3ff', '#fff', '#2fd2ea'][i % 3], s: rand(5, 11), dia: true }); }
          fx.badges.push({ x: x + 26, y: y - 26, text: '!!', col: '#1fc8dc', life: 2.2, max: 2.2 });
          this.float(x, y - 54, 'БЛЕСТЯЩИЙ ХОД', '#6ff3ff', 24); this.flash('#8ff6ff', 0.4); this.fx.pulse = 1; this.shake = Math.max(this.shake, 0.25);
          this.onSound('brilliant');
        } else {
          this.ring(x, y, 70, 'rgba(120,230,90,.9)', 0.6, 5);
          fx.badges.push({ x: x + 26, y: y - 26, text: '!', col: '#5cbf3a', life: 1.8, max: 1.8 });
          this.float(x, y - 54, 'Отличный ход', '#9cf27a', 20); this.onSound('great');
        }
      } else if (kind === 'card') {
        const me = this.flip ? 'b' : 'w';
        if (e[1] === me) { this.banner('🃏 Новая карта заклинания!', '#ffd23c'); this.onSound('sparkle'); }
      } else if (kind === 'cardfull') {
        const me = this.flip ? 'b' : 'w';
        if (e[1] === me) this.float(W / 2, W - 46, 'Рука заполнена!', '#ff9a6b', 18);
      } else if (kind === 'soul') {
        this.float(this.X(e[1]), this.Y(e[2]) - 36, `+${e[4]} 🔮`, '#d9a6ff', 19);
      } else if (kind === 'upg') {
        const me = this.flip ? 'b' : 'w';
        this.banner(e[1] === me ? '🌳 Прокачка изучена!' : '🌳 Соперник прокачался!', e[1] === me ? '#8fd14f' : '#c58bff');
        this.onSound('upgrade');
      } else if (kind === 'totem') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.ring(x, y, 110, 'rgba(255,220,90,.95)', 0.9, 8);
        this.burst(x, y, 40, ['#ffd23c', '#fff6b0', '#fff'], 380, 6);
        this.flash('#ffd23c', 0.45);
        this.banner('🛡 ТОТЕМ СПАС КОРОЛЯ!', '#ffd23c');
        this.onSound('bonus');
      } else if (kind === 'bonusready') {
        const me = this.flip ? 'b' : 'w';
        if (e[1] === me) this.banner('⏳ После хода будет ещё один!', '#7ad9ff');
        this.onSound('warp');
      } else if (kind === 'revive') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.ring(x, y, 76, 'rgba(90,255,160,.95)', 0.75, 6);
        this.burst(x, y, 28, ['#5affa0', '#c8ffe0', '#8fd14f', '#fff'], 260, 5);
        this.float(x, y - 50, '⚰ ВОСКРЕСЛА!', '#7affb2', 20);
        this.onSound('revive');
      } else if (kind === 'risen') {
        this.banner('☠ ВОССТАНИЕ МЕРТВЕЦОВ!', '#7affb2');
        this.flash('#2ed573', 0.3);
        this.shake = Math.max(this.shake, 0.3);
        this.onSound('revive');
      } else if (kind === 'salvage') {
        const me = this.flip ? 'b' : 'w';
        if (e[1] === me) { this.float(W / 2, W - 46, 'Карта распылена: +1 🔮', '#d9a6ff', 19); this.onSound('salvage'); }
      } else if (kind === 'combo') {
        const me = this.flip ? 'b' : 'w';
        const lbl = e[1] === me ? `🔥 КОМБО ×${e[2]}! (+${e[3]} 🔮)` : `🔥 Комбо соперника ×${e[2]}!`;
        this.banner(lbl, '#ff9f43');
        this.onSound('combo');
      } else if (kind === 'corgi') {
        this.banner('🐕 КОРГИ НА ОХОТЕ!', '#ffb347');
        this.onSound('car');
      } else if (kind === 'wall') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.burst(x, y, 16, ['#bd1f1f', '#f0968c', '#c8b8a6'], 200, 5);
        this.onSound('wall');
      } else if (kind === 'swap') {
        for (const [x, y] of [[e[1], e[2]], [e[3], e[4]]]) {
          this.ring(this.X(x), this.Y(y), 62, 'rgba(255,210,60,.95)', 0.55, 5);
          this.burst(this.X(x), this.Y(y), 16, ['#ffd23c', '#7ad9ff', '#fff'], 220, 4);
        }
        this.float(this.X(e[3]), this.Y(e[4]) - 50, '🔁 ОБМЕН С КОРОЛЁМ!', '#ffd23c', 19);
        this.onSound('portal');
      } else if (kind === 'clone') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.ring(x, y, 60, 'rgba(130,235,255,.95)', 0.6, 5);
        this.burst(x, y, 22, ['#7ad9ff', '#fff', '#c58bff'], 230, 4.5);
        this.float(x, y - 50, '🪞 КЛОН!', '#9be8ff', 20);
        this.onSound('clone');
      } else if (kind === 'kingshot') {
        this.banner('🔫 КОРОЛЬ ВЗЯЛ СТВОЛ!', '#ff6a5a');
        this.onSound('charge');
      } else if (kind === 'steal') {
        const me = this.flip ? 'b' : 'w';
        this.banner(e[1] === me ? '🕵 Карманник стащил карту!' : '🕵 У вас украли карту!', '#c58bff');
        this.onSound('steal');
      } else if (kind === 'reflectset') {
        const me = this.flip ? 'b' : 'w';
        if (e[1] === me) { this.banner('🪞 Отражение активно!', '#7ce0ff'); this.onSound('reflect'); }
      } else if (kind === 'reflect') {
        this.banner('🪞 ОТРАЖЕНИЕ! Карта полетела обратно!', '#7ce0ff');
        this.flash('#7ce0ff', 0.35);
        this.onSound('reflect');
      } else if (kind === 'trojanset') {
        const me = this.flip ? 'b' : 'w';
        if (e[1] === me) { this.banner('🐴 Троянский конь внедрён!', '#ffbe55'); this.onSound('click'); }
      } else if (kind === 'trojan') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.burst(x, y, 55, ['#ffbe55', '#ff5a3c', '#fff', '#c58bff'], 380, 7);
        this.ring(x, y, 120, '#ffbe55', 0.7, 7);
        this.banner('🐴 ТРОЯНСКИЙ КОНЬ ВСКРЫЛСЯ!', '#ffbe55');
        this.shake = Math.max(this.shake, 0.4);
        this.onSound('boom');
      } else if (kind === 'tax') {
        const me = this.flip ? 'b' : 'w';
        this.banner(e[1] === me ? `💸 Налоговая: +${e[3]} 🔮 от врага!` : `💸 Налоговая забрала ${e[3]} 🔮!`, '#ffd23c');
        this.onSound('steal');
      } else if (kind === 'berserk') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.ring(x, y, 70, '#ff453a', 0.6, 6);
        this.float(x, y - 48, '🔥 БЕРСЕРК!', '#ff6a5a', 20);
        this.onSound('combo');
      } else if (kind === 'berserkend') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.burst(x, y, 28, ['#ff453a', '#ff9f43', '#fff'], 260, 5);
        this.float(x, y - 44, 'Сгорел в бою', '#ff9f43', 16);
      } else if (kind === 'emp') {
        this.banner('📡 ЭМИ! Щиты и карты вырублены!', '#7ad9ff');
        this.flash('#7ad9ff', 0.4);
        this.shake = Math.max(this.shake, 0.3);
        this.onSound('emp');
      } else if (kind === 'harpoon') {
        const x1 = this.X(e[1]), y1 = this.Y(e[2]), x2 = this.X(e[3]), y2 = this.Y(e[4]);
        fx.chains.push({ x1, y1, x2, y2, life: 0.6, max: 0.6 });
        this.ring(x2, y2, 48, '#ffd23c', 0.4, 4);
        this.onSound('harpoon');
      } else if (kind === 'kamikaze') {
        const x1 = this.X(e[1]), y1 = this.Y(e[2]), x2 = this.X(e[3]), y2 = this.Y(e[4]);
        fx.drones.push({ x1, y1, x2, y2, t: 0, dur: 0.35 });
        this.banner('🚀 FPV-ПЕШКА ПОШЛА!', '#ff8a5c');
        this.onSound('kamikaze');
      } else if (kind === 'armageddon') {
        this.banner('☄☄☄ МИФИЧЕСКИЙ АРМАГЕДДОН!', '#ffd23c');
        this.flash('#ff8a3c', 0.45); this.shake = 0.5;
        this.onSound('craft');
      } else if (kind === 'zero') {
        this.banner(`❄ АБСОЛЮТНЫЙ НОЛЬ (${e[2]} фигур)!`, '#9be8ff');
        this.flash('#9be8ff', 0.4);
        this.onSound('freeze');
      } else if (kind === 'throne') {
        this.banner('👑 ТРОН БЕССМЕРТНЫХ!', '#7affb2');
        this.flash('#7affb2', 0.35);
        this.onSound('revive');
      } else if (kind === 'mythic') {
        const me = this.flip ? 'b' : 'w';
        if (e[1] === me) { this.banner('✨ МИФИЧЕСКАЯ КАРТА ПОЛУЧЕНА!', '#ffd23c'); this.flash('#ffd23c', 0.3); this.onSound('craft'); }
      } else if (kind === 'sacrifice') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.burst(x, y, 24, ['#ff453a', '#c58bff', '#ffd23c'], 240, 5);
        this.float(x, y - 44, `🩸 +${e[4]} 🔮`, '#ff9a8a', 20);
        this.onSound('sacrifice');
      } else if (kind === 'bounty') {
        this.float(this.X(e[1]), this.Y(e[2]) - 64, `💀 НАГРАДА ×2! (+${e[4]} 🔮)`, '#ffd23c', 20);
        this.onSound('bonus');
      } else if (kind === 'veteran') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.ring(x, y, 76, '#ffd23c', 0.8, 6);
        this.banner('👑 НОВЫЙ ВЕТЕРАН (3 убийства)!', '#ffd23c');
        this.onSound('upgrade');
      } else if (kind === 'turretspawn') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.ring(x, y, 60, '#8fd14f', 0.6, 5);
        this.banner('⚙ Автотурель развёрнута!', '#8fd14f');
        this.onSound('wall');
      } else if (kind === 'turretshot') {
        const x1 = this.X(e[1]), y1 = this.Y(e[2]), x2 = this.X(e[3]), y2 = this.Y(e[4]);
        fx.lasers.push({ x1, y1, x2, y2, life: 0.3, max: 0.3, col: e[5] === 'w' ? '#8fd14f' : '#c58bff' });
        this.onSound('turret');
      } else if (kind === 'bossspawn') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.ring(x, y, 160, '#ff3b54', 1.0, 8);
        this.banner('🤖 БОСС МЕХА-КОНЬ ВЫШЕЛ В ЦЕНТР!', '#ff4d63');
        this.flash('#ff3b54', 0.35); this.shake = 0.55;
        this.onSound('boss');
      } else if (kind === 'bosshit') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.burst(x, y, 36, ['#ff4d63', '#ffd23c', '#fff'], 320, 6);
        this.float(x, y - 50, `БРОНЯ СЛОМАНА! (${e[3]} HP)`, '#ff9a8a', 18);
        this.onSound('clang');
      } else if (kind === 'bossdead') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.burst(x, y, 90, ['#ffd23c', '#ff4d63', '#c58bff', '#fff'], 520, 9);
        this.banner('🏆 БОСС ПОВЕРЖЕН! +10 🔮 и МИФИК!', '#ffd23c');
        this.flash('#ffd23c', 0.5); this.shake = 0.6;
        this.onSound('craft');
      } else if (kind === 'gravwarn') {
        const lbl = { up: 'ВВЕРХ ⬆', down: 'ВНИЗ ⬇', left: 'ВЛЕВО ⬅', right: 'ВПРАВО ➡' }[e[1]] || e[1];
        this.banner(`🧲 ГРАВИТАЦИЯ: ${lbl}!`, '#ffd23c');
        this.onSound('gravity');
      } else if (kind === 'gravity') {
        this.shake = Math.max(this.shake, 0.45);
        this.onSound('gravity');
      } else if (kind === 'blackout') {
        this.banner('🌑 БЛЭКАУТ НА 15 СЕКУНД!', '#b0a2ff');
        this.onSound('blackout');
      } else if (kind === 'revolt') {
        this.banner('⚔ БУНТ ПЕШЕК НА 15 СЕКУНД!', '#ffd23c');
        this.flash('#ffd23c', 0.3);
        this.onSound('revolt');
      } else if (kind === 'revoltend') {
        this.banner('Бунт пешек закончился', '#a9b79a');
      } else if (kind === 'lava') {
        this.banner(`🌋 ПОЛ — ЭТО ЛАВА! (кольцо ${e[1]})`, '#ff7b29');
        this.flash('#ff5a22', 0.35); this.shake = 0.4;
        this.onSound('lava');
      } else if (kind === 'burn') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        this.burst(x, y, 22, ['#ff5a22', '#ffd23c', '#ff9f43'], 220, 5);
        this.onSound('lava');
      } else if (kind === 'sticker') {
        const x = this.X(e[1]), y = this.Y(e[2]);
        fx.stickers.push({ x, y, icon: STICKER_ICON[e[3]] || '😀', life: 2.6, max: 2.6 });
        this.onSound('sticker');
      } else if (kind === 'evcard') {
        const me = this.flip ? 'b' : 'w';
        if (e[1] === me) { this.banner('🌪 ВЫПАЛА ИВЕНТ-КАРТА!', '#ff9f43'); this.flash('#ff9f43', 0.25); this.onSound('evdrop'); }
      } else if (kind === 'evsteal') {
        const me = this.flip ? 'b' : 'w';
        this.banner(e[1] === me ? '🧤 Украдена ИВЕНТ-карта!' : '🧤 У тебя украли ИВЕНТ-карту!', '#ff9f43');
        this.flash('#c58bff', 0.3); this.onSound('steal');
      }
    }
    startScene(winner, onDone) { this.mode = 'showdown'; this.sceneT = 0; this.winner = winner; this.onSceneDone = onDone; this.onSound('fanfare'); }
    update(dt) {
      this.t += dt;
      const k = 1 - Math.exp(-dt * 13);
      for (const p of this.pieces.values()) { p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; p.lift = Math.hypot(p.tx - p.x, p.ty - p.y) > 3; }
      for (const c of this.cars) c.x += c.d * 7 * dt;
      for (const d of this.corgis) { d.x += d.d * 3.75 * dt; d.ph += dt * 18; }
      for (const s of this.shots) s.t = Math.min(1, s.t + dt / 0.7);
      for (const g of this.guns) g.age += dt;
      for (const b of this.bombs) b.left -= dt;
      for (const p of this.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96; p.life -= dt; }
      this.parts = this.parts.filter((p) => p.life > 0);
      this.shake = Math.max(0, this.shake - dt);
      const fx = this.fx;
      fx.flash = Math.max(0, fx.flash - dt * 1.6); fx.pulse = Math.max(0, fx.pulse - dt * 2.2);
      for (const a of [fx.texts, fx.rings, fx.trails, fx.decals, fx.badges, fx.bolts, fx.lasers, fx.chains, fx.stickers]) { for (const o of a) o.life -= dt; }
      fx.texts = fx.texts.filter((o) => o.life > 0); fx.rings = fx.rings.filter((o) => o.life > 0); fx.trails = fx.trails.filter((o) => o.life > 0);
      fx.decals = fx.decals.filter((o) => o.life > 0); fx.badges = fx.badges.filter((o) => o.life > 0); fx.bolts = fx.bolts.filter((o) => o.life > 0);
      fx.lasers = fx.lasers.filter((o) => o.life > 0); fx.chains = fx.chains.filter((o) => o.life > 0); fx.stickers = fx.stickers.filter((o) => o.life > 0);
      for (const d of fx.drones) d.t += dt; fx.drones = fx.drones.filter((d) => d.t < d.dur);
      for (const o of fx.chutes) o.life -= dt; fx.chutes = fx.chutes.filter((o) => o.life > 0);
      if (fx.navy) { fx.navy.life -= dt; if (fx.navy.life <= 0) fx.navy = null; }
      for (const b of fx.boats) b.t += dt; fx.boats = fx.boats.filter((b) => b.t < b.dur + 0.5);
      for (const o of fx.tornados) o.life -= dt; fx.tornados = fx.tornados.filter((o) => o.life > 0);
      for (const u of fx.ufos) u.t += dt; fx.ufos = fx.ufos.filter((u) => u.t < u.dur);
      if (fx.banner) { fx.banner.life -= dt; if (fx.banner.life <= 0) fx.banner = null; }
      for (const pl of this.planes) pl.x += pl.d * 6 * dt;
      for (const k of this.strikes) k.left -= dt;
      for (const p of this.parts) if (p.dia) p.vy += 120 * dt;
      if (this.mode !== 'board') {
        this.sceneT += dt;
        if (this.mode === 'showdown' && this.sceneT > 4.6) { this.mode = 'win'; this.sceneT = 0; }
        if (this.mode === 'win' && this.sceneT > 1.6 && this.onSceneDone) { const f = this.onSceneDone; this.onSceneDone = null; f(); }
      }
    }
    draw() {
      const ctx = this.ctx;
      ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      if (this.mode === 'showdown') { drawShowdown(ctx, this.sceneT, this.winner); return; }
      if (this.mode === 'win') { drawWin(ctx, this.sceneT, this.winner); return; }
      ctx.save();
      const fx = this.fx;
      if (fx.pulse > 0) { const z = 1 + fx.pulse * 0.035; ctx.translate(W / 2, W / 2); ctx.scale(z, z); ctx.translate(-W / 2, -W / 2); }
      if (this.shake > 0) ctx.translate(rand(-5, 5) * this.shake * 3, rand(-5, 5) * this.shake * 3);
      this.drawBoard(ctx);
      if (fx.navy) {
        const k = 1 - fx.navy.life / fx.navy.max, al = Math.min(1, k / 0.1, fx.navy.life / 0.6);
        ctx.save(); ctx.globalAlpha = al;
        for (const top of [true, false]) {
          const g = ctx.createLinearGradient(0, top ? 0 : W, 0, top ? 70 : W - 70); g.addColorStop(0, 'rgba(20,70,120,.92)'); g.addColorStop(1, 'rgba(20,70,120,0)');
          ctx.fillStyle = g; ctx.fillRect(0, top ? 0 : W - 70, W, 70);
          for (let i = 0; i < 9; i++) { const wx = ((i * 90 + this.t * 40) % (W + 90)) - 45, wy = top ? 14 + (i % 3) * 12 : W - 14 - (i % 3) * 12; ctx.beginPath(); ctx.ellipse(wx, wy, 28, 4, 0, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 2; ctx.stroke(); }
          const sx = W * (top ? 0.72 : 0.28), sy = top ? 22 : W - 22, f = top ? 1 : -1, fire = Math.sin(this.t * 7) > 0.6 && k > 0.12 && k < 0.65;
          ctx.save(); ctx.translate(sx, sy); ctx.scale(1, f);
          poly(ctx, [[-120, -6], [110, -6], [140, 10], [-100, 22], [-130, 6]], '#4a5663', '#1c232b', 3);
          rrect(ctx, -40, -26, 70, 22, 5, '#5d6b79', '#1c232b', 3); rrect(ctx, -20, -40, 30, 16, 4, '#6d7c8b', '#1c232b', 3);
          line(ctx, 60, -16, 112, -16, '#252d36', 7); line(ctx, 60, -4, 112, -4, '#252d36', 7); line(ctx, -80, -12, -40, -12, '#252d36', 6);
          if (fire) { circle(ctx, 120, -10, 20, '#ffe07a'); circle(ctx, 120, -10, 10, '#fff'); }
          ctx.restore();
        }
        ctx.restore();
      }
      for (const d of fx.decals) { const a = Math.min(1, d.life / d.max) * 0.5; ctx.globalAlpha = a; ellipse(ctx, d.x, d.y, d.r, d.r * 0.85, '#15110e'); ctx.globalAlpha = a * 0.7; ellipse(ctx, d.x, d.y, d.r * 0.6, d.r * 0.5, '#000'); }
      ctx.globalAlpha = 1;
      for (const k of this.strikes) {         // предупреждающие прицелы
        const x = this.X(k.c + 0.5), y = this.Y(k.r + 0.5), prog = 1 - Math.max(0, k.left) / k.total;
        if (k.type === 'meteor') drawCrosshair(ctx, x, y, S * 1.5, prog, '#ff5a3c');
        else if (k.type === 'bolt') drawCrosshair(ctx, x, y, S * 0.5, prog, '#9cc4ff');
        else drawCrosshair(ctx, x, y, S * 0.34, prog, '#ff6a4d');
      }
      for (const it of this.items) drawHammer(ctx, this.X(it.c + 0.5), this.Y(it.r + 0.5), this.t);
      for (const b of this.bombs) drawBomb(ctx, this.X(b.c + 0.5), this.Y(b.r + 0.5), b.left);
      for (const o of this.obst) {
        const x = this.X(o.c + 0.5), y = this.Y(o.r + 0.5);
        if (o.type === 'wall') {
          drawWall(ctx, x, y);
          if (o.elec) {
            ctx.save(); ctx.strokeStyle = '#7ce0ff'; ctx.lineWidth = 3; ctx.globalAlpha = 0.65 + 0.35 * Math.sin(this.t * 18 + o.r);
            ctx.strokeRect(x - S / 2 + 5, y - S / 2 + 11, S - 10, S - 22);
            ctx.font = '700 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#d4f6ff'; ctx.fillText('⚡', x, y + 4); ctx.restore();
          }
        } else if (o.type === 'turret') drawTurret(ctx, x, y, o.owner, this.t);
        else drawCatapult(ctx, x, y, this.t);
      }
      const list = [...this.pieces.values()].sort((a, b) => (a.lift ? 1 : 0) - (b.lift ? 1 : 0) || a.y - b.y);
      for (const m of this.mines) {
        const x = this.X(m.c + 0.5), y = this.Y(m.r + 0.5), blink = Math.floor(this.t * 3) % 2 === 0;
        ctx.save(); ctx.translate(x, y);
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; line(ctx, Math.cos(a) * 12, Math.sin(a) * 12, Math.cos(a) * 24, Math.sin(a) * 24, '#2b2b30', 5); }
        circle(ctx, 0, 0, 16, '#3a3a40', '#16161a', 3); circle(ctx, 0, 0, 6, blink ? '#ff4a3a' : '#7a1f18'); ctx.restore();
      }
      for (const st of this.stars) {
        const x = this.X(st.c + 0.5), y = this.Y(st.r + 0.5), a = this.t * 2, pr = 1 + 0.12 * Math.sin(this.t * 5);
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(a) * 0.25); ctx.scale(pr, pr);
        ctx.shadowColor = '#ffd23c'; ctx.shadowBlur = 18;
        ctx.beginPath(); for (let i = 0; i < 10; i++) { const rr = i % 2 ? 13 : 30, an = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); } ctx.closePath();
        ctx.fillStyle = '#ffd23c'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff3b0'; ctx.stroke(); ctx.restore();
      }
      for (const bt of fx.boats) {
        const k = Math.min(1, bt.t / bt.dur), e2 = 1 - Math.pow(1 - k, 2), x = bt.sx + (bt.x - bt.sx) * e2, y = bt.sy + (bt.y - bt.sy) * e2, d = bt.top ? 1 : -1;
        const out = bt.t > bt.dur ? Math.min(1, (bt.t - bt.dur) / 0.5) : 0;
        ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(x, y); ctx.scale(1, -d);
        if (k < 1) for (let i = 1; i < 6; i++) { ctx.globalAlpha = (1 - out) * (0.5 - i * 0.07); ellipse(ctx, 0, -i * 16, 16 + i * 4, 5, '#fff'); }
        ctx.globalAlpha = 1 - out;
        poly(ctx, [[-26, 28], [26, 28], [30, -6], [0, -34], [-30, -6]], '#6f7a54', '#2a3020', 3);
        rrect(ctx, -22, -2, 44, 12, 3, '#566040', null);
        const ramp = k > 0.85 ? Math.min(1, (k - 0.85) / 0.15) : 0;
        poly(ctx, [[-18, -30 + 4], [18, -30 + 4], [18 + 8 * ramp, -30 - 22 * ramp], [-18 - 8 * ramp, -30 - 22 * ramp]], '#3d4630', '#1b2012', 2);
        for (let i = -1; i <= 1; i++) { circle(ctx, i * 12, 8, 6.5, '#8a9a58', '#2a3020', 2); circle(ctx, i * 12, 5, 4.5, '#5b6a3a', '#2a3020', 2); }
        ctx.restore();
      }
      for (const tr of fx.trails) {
        const a = tr.life / tr.max, g = ctx.createLinearGradient(tr.x1, tr.y1, tr.x2, tr.y2);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, tr.cap ? `rgba(255,120,80,${0.55 * a})` : `rgba(255,255,255,${0.4 * a})`);
        ctx.strokeStyle = g; ctx.lineWidth = 16 * a + 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(tr.x1, tr.y1); ctx.lineTo(tr.x2, tr.y2); ctx.stroke();
      }
      const trojanMap = new Map((this.trojans || []).map(([id, , , sec]) => [id, sec]));
      for (const p of list) {
        if (p.hideUntil && this.t < p.hideUntil) continue;
        if (p.bossHp > 0 || p.color === 'x') { drawBossPiece(ctx, p.x, p.y, p.bossHp || 1, this.t); continue; }
        if (p.kills >= 1) {
          const vCol = p.kills >= 3 ? '#ffd23c' : p.kills === 2 ? '#d7e0ea' : '#cd7f32';
          circle(ctx, p.x, p.y + 4, S * 0.42, p.kills >= 3 ? 'rgba(255,210,60,.14)' : null, vCol, p.kills >= 3 ? 3 : 2);
        }
        if (p.berserk) {
          ctx.save(); ctx.translate(p.x, p.y); const bp = 1 + 0.08 * Math.sin(this.t * 14); ctx.scale(bp, bp);
          circle(ctx, 0, 0, S * 0.46, 'rgba(255,70,50,.25)', '#ff453a', 3); ctx.restore();
        }
        if (p.revived) {
          ctx.save(); ctx.translate(p.x, p.y + 2);
          const pr = 1 + 0.05 * Math.sin(this.t * 6 + p.id);
          ctx.scale(pr, pr);
          circle(ctx, 0, 0, S * 0.41, 'rgba(90,255,160,.14)', 'rgba(90,255,160,.65)', 2);
          ctx.restore();
        }
        if (p.kind === 'K' && this.totems && this.totems[p.color]) {
          ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1 + 0.06 * Math.sin(this.t * 5), 1 + 0.06 * Math.sin(this.t * 5));
          circle(ctx, 0, 0, S * 0.47, 'rgba(255,210,60,.18)', '#ffd23c', 3); ctx.restore();
        }
        drawPiece(ctx, p.kind, p.color, p.x, p.y, S * 0.92, { lift: p.lift });
        if (p.revived) {
          ctx.save(); ctx.font = '700 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = '#7affb2'; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 3;
          ctx.strokeText('✦', p.x - S * 0.3, p.y - S * 0.3); ctx.fillText('✦', p.x - S * 0.3, p.y - S * 0.3);
          ctx.restore();
        }
        if (p.kills >= 2) {
          const vCol = p.kills >= 3 ? '#ffd23c' : '#d7e0ea';
          circle(ctx, p.x + S * 0.3, p.y + S * 0.28, 10, '#141914', vCol, 2);
          ctx.save(); ctx.font = '900 10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = vCol;
          ctx.fillText(p.kills >= 3 ? '👑' : String(p.kills), p.x + S * 0.3, p.y + S * 0.29); ctx.restore();
        }
        if (trojanMap.has(p.id)) {
          ctx.save(); ctx.font = '700 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          circle(ctx, p.x + S * 0.28, p.y - S * 0.28, 11, 'rgba(30,20,0,.85)', '#ffbe55', 2);
          ctx.fillStyle = '#ffbe55'; ctx.fillText(String(trojanMap.get(p.id)), p.x + S * 0.28, p.y - S * 0.27); ctx.restore();
        }
      }
      for (const d of this.corgis) drawCorgi(ctx, this.X(d.x), this.Y(d.row + 0.5), this.flip ? -d.d : d.d, d.ph);
      for (const g of this.guns) {
        const s = this.pieces.get(g.sid); if (!s) continue;
        drawGun(ctx, g, s.x, s.y, this.X(g.tx), this.Y(g.ty));
      }
      for (const s of this.shots) {
        const t = this.pieces.get(s.id); if (!t) continue;
        const sx = this.X(s.sx), sy = this.Y(s.sy);
        const x = sx + (t.x - sx) * s.t, y = sy + (t.y - sy) * s.t - Math.sin(s.t * Math.PI) * 110;
        circle(ctx, x, y, 9, '#463c37'); circle(ctx, x - 2, y - 2, 4, '#96826e');
      }
      for (const c of this.cars) drawCar(ctx, this.X(c.x), this.Y(c.row + 0.5), this.flip ? -c.d : c.d);
      for (const f of this.frozen) {
        const x = this.X(f.c + 0.5), y = this.Y(f.r + 0.5), a = Math.min(1, f.left / 2) * 0.9;
        ctx.save(); ctx.globalAlpha = a; rrect(ctx, x - S * 0.4, y - S * 0.44, S * 0.8, S * 0.88, 14, 'rgba(160,220,255,.55)', '#e9f9ff', 3);
        line(ctx, x - 20, y - 22, x + 4, y + 4, 'rgba(255,255,255,.8)', 2); line(ctx, x + 4, y + 4, x + 22, y - 10, 'rgba(255,255,255,.8)', 2); line(ctx, x + 4, y + 4, x - 6, y + 28, 'rgba(255,255,255,.8)', 2);
        ctx.font = '700 16px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText('❄', x + S * 0.28, y - S * 0.28); ctx.restore();
      }
      for (const h of this.shields) {
        const x = this.X(h.c + 0.5), y = this.Y(h.r + 0.5), a = Math.min(1, h.left / 2), pr = 1 + 0.04 * Math.sin(this.t * 6);
        ctx.save(); ctx.globalAlpha = 0.9 * a; ctx.translate(x, y - 4); ctx.scale(pr, pr);
        const g = ctx.createRadialGradient(0, 0, 18, 0, 0, 44); g.addColorStop(0, 'rgba(120,220,255,.05)'); g.addColorStop(1, 'rgba(120,220,255,.45)');
        circle(ctx, 0, 0, 44, g, 'rgba(190,240,255,.95)', 3); ctx.beginPath(); ctx.arc(-4, -4, 36, Math.PI * 1.1, Math.PI * 1.5); ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 4; ctx.stroke(); ctx.restore();
      }
      for (const o of fx.chutes) {
        const k = 1 - o.life / o.max, up = (1 - k) * 150, al = k > 0.7 ? (1 - k) / 0.3 : 1;
        ctx.save(); ctx.globalAlpha = al; const yy = o.y - up - 28;
        for (const dx of [-24, 0, 24]) line(ctx, o.x + dx * 0.4, o.y - up - 4, o.x + dx, yy + 6, '#fff', 2);
        ctx.beginPath(); ctx.arc(o.x, yy + 6, 34, Math.PI, 0); ctx.fillStyle = '#ff5a5a'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
        ctx.beginPath(); ctx.arc(o.x, yy + 6, 34, Math.PI * 1.35, Math.PI * 1.65); ctx.strokeStyle = '#fff'; ctx.lineWidth = 12; ctx.stroke(); ctx.restore();
      }
      for (const o of fx.tornados) {
        const k = 1 - o.life / o.max, al = Math.sin(k * Math.PI);
        ctx.save(); ctx.globalAlpha = 0.75 * al;
        for (let i = 0; i < 12; i++) { const yy = o.y + 70 - i * 13, rw = 12 + i * 6, ph = this.t * 14 + i * 0.9; ctx.strokeStyle = i % 2 ? '#dff2fa' : '#9fc4d8'; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(o.x + Math.sin(ph * 0.3) * 6, yy, rw, rw * 0.28, 0, ph % 6.28, (ph % 6.28) + 4.2); ctx.stroke(); }
        ctx.restore();
      }
      for (const k of this.strikes) {
        const x = this.X(k.c + 0.5), y = this.Y(k.r + 0.5), kk = Math.max(0, k.left) / k.total;
        if (k.type === 'meteor') drawMeteor(ctx, x, y, kk); else if (k.type === 'air') drawFallingBomb(ctx, x, y, kk);
        else if (k.type === 'bolt') { ctx.save(); ctx.globalAlpha = 0.25 + 0.5 * (1 - kk); circle(ctx, x, y, S * 0.42, null, '#bcd8ff', 4); ctx.restore(); }
      }
      for (const u of fx.ufos) {
        const t = u.t; let x, y, beam = 0, gy = 0;
        if (t < 0.55) { x = u.x1; y = u.y1 - 90 + 50 * Math.min(1, t / 0.3); beam = Math.min(1, t / 0.3); gy = -(t / 0.55) * 90; if (u.ghost) { ctx.save(); ctx.globalAlpha = 1 - t / 0.55; drawPiece(ctx, u.ghost.kind, u.ghost.color, u.x1, u.y1 + gy, S * 0.92 * (1 - t * 0.5), {}); ctx.restore(); } }
        else if (t < 1.15) { const k = (t - 0.55) / 0.6, e = k * k * (3 - 2 * k); x = u.x1 + (u.x2 - u.x1) * e; y = u.y1 - 40 + (u.y2 - u.y1) * e - Math.sin(k * Math.PI) * 30; if (u.ghost) { ctx.save(); ctx.globalAlpha = 0.5; drawPiece(ctx, u.ghost.kind, u.ghost.color, x, y + 36, S * 0.6, {}); ctx.restore(); } }
        else { x = u.x2; y = u.y2 - 40 - 50 * Math.max(0, (t - 1.5) / 0.4); beam = 1 - Math.max(0, (t - 1.45) / 0.45); }
        drawUfo(ctx, x, y, this.t, beam);
      }
      for (const pl of this.planes) drawPlane(ctx, this.X(pl.x), this.Y(pl.row + 0.5) - 30, this.flip ? -pl.d : pl.d, this.t);
      for (const b of fx.bolts) drawBolt(ctx, b.pts, Math.min(1, b.life / b.max * 1.6));
      for (const p of this.parts) {
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.max));
        if (p.dia) diamond(ctx, p.x, p.y, Math.max(1, p.s * (p.life / p.max + 0.3)), p.c); else circle(ctx, p.x, p.y, Math.max(0.5, p.s * (p.life / p.max + 0.3)), p.c);
      }
      ctx.globalAlpha = 1;
      for (const r of fx.rings) { const k = 1 - r.life / r.max; ctx.save(); ctx.globalAlpha = 1 - k; ctx.strokeStyle = r.col; ctx.lineWidth = r.lw * (1 - k * 0.6); ctx.beginPath(); ctx.arc(r.x, r.y, r.r * (0.2 + 0.8 * Math.sin(k * Math.PI / 2)), 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
      for (const b of fx.badges) badge(ctx, b.x, b.y, b.text, b.col, 1 - b.life / b.max);
      for (const t of fx.texts) {
        const k = 1 - t.life / t.max; ctx.save(); ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1; ctx.font = `800 ${t.size}px 'Segoe UI', Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(t.text, Math.min(W - 90, Math.max(90, t.x)), t.y - k * 30); ctx.fillStyle = t.col; ctx.fillText(t.text, Math.min(W - 90, Math.max(90, t.x)), t.y - k * 30); ctx.restore();
      }
      for (const lz of fx.lasers) {
        const a = lz.life / lz.max; ctx.save(); ctx.globalAlpha = a;
        line(ctx, lz.x1, lz.y1, lz.x2, lz.y2, lz.col, 7 * a + 2); line(ctx, lz.x1, lz.y1, lz.x2, lz.y2, '#fff', 2); ctx.restore();
      }
      for (const ch of fx.chains) {
        const a = ch.life / ch.max; ctx.save(); ctx.globalAlpha = a;
        ctx.setLineDash([8, 6]); line(ctx, ch.x1, ch.y1, ch.x2, ch.y2, '#ffd23c', 5); ctx.setLineDash([]);
        circle(ctx, ch.x1, ch.y1, 9, '#c8d6e5', '#222', 2); ctx.restore();
      }
      for (const dr of fx.drones) {
        const k = dr.t / dr.dur, x = dr.x1 + (dr.x2 - dr.x1) * k, y = dr.y1 + (dr.y2 - dr.y1) * k - Math.sin(k * Math.PI) * 55;
        ctx.save(); ctx.translate(x, y); ctx.font = '900 28px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('🚀', 0, 0); ctx.restore();
      }
      if (this.bo > 0) {
        const dctx = this.darkCtx, me = this.flip ? 'b' : 'w';
        dctx.globalCompositeOperation = 'source-over';
        dctx.fillStyle = 'rgba(6,8,14,0.92)';
        dctx.fillRect(0, 0, W, W);
        dctx.globalCompositeOperation = 'destination-out';
        const hole = (hx, hy, hr) => { const g = dctx.createRadialGradient(hx, hy, hr * 0.25, hx, hy, hr); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); dctx.fillStyle = g; dctx.beginPath(); dctx.arc(hx, hy, hr, 0, Math.PI * 2); dctx.fill(); };
        for (const p of this.pieces.values()) if (p.color === me || p.bossHp > 0) hole(p.x, p.y, 78);
        for (const m of this.mines) hole(this.X(m.c + 0.5), this.Y(m.r + 0.5), 44);
        for (const h of this.shields) hole(this.X(h.c + 0.5), this.Y(h.r + 0.5), 62);
        for (const c of this.cars) hole(this.X(c.x + c.d * 0.8), this.Y(c.row + 0.5), 115);
        for (const b of fx.bolts) if (b.pts.length) hole(b.pts[b.pts.length - 1][0], b.pts[b.pts.length - 1][1], 140);
        ctx.drawImage(this.darkCv, 0, 0);
      }
      if (this.grav) drawGravArrow(ctx, this.grav[0], this.t);
      for (const st of fx.stickers) {
        const k = 1 - st.life / st.max, sc = k < 0.15 ? 0.4 + k / 0.15 * 0.8 : 1.0 + Math.sin(k * 10) * 0.05;
        ctx.save(); ctx.translate(st.x, st.y - k * 28); ctx.scale(sc, sc); ctx.globalAlpha = k > 0.72 ? (1 - k) / 0.28 : 1;
        ctx.font = '900 44px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(st.icon, 0, 0); ctx.restore();
      }
      if (fx.flash > 0) { ctx.globalAlpha = Math.min(0.7, fx.flash); ctx.fillStyle = fx.flashCol; ctx.fillRect(-20, -20, W + 40, W + 40); ctx.globalAlpha = 1; }
      ctx.restore();
      if (fx.banner) {
        const b = fx.banner, k = 1 - b.life / b.max, a = k < 0.1 ? k / 0.1 : k > 0.8 ? (1 - k) / 0.2 : 1, sl = (1 - Math.min(1, k / 0.12)) * 40;
        ctx.save(); ctx.globalAlpha = a; ctx.font = "900 30px 'Segoe UI', Arial, sans-serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const tw = ctx.measureText(b.text).width + 50; rrect(ctx, W / 2 - tw / 2, 18 - sl, tw, 52, 26, 'rgba(10,14,8,.78)', b.col, 3);
        ctx.fillStyle = b.col; ctx.fillText(b.text, W / 2, 45 - sl); ctx.restore();
      }
    }
    drawBoard(ctx) {
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const sc = this.flip ? 7 - c : c, sr = this.flip ? 7 - r : r;
        ctx.fillStyle = (r + c) % 2 === 0 ? LIGHT : DARK; ctx.fillRect(sc * S, sr * S, S + 0.5, S + 0.5);
        if (this.lv > 0 && (r < this.lv || r > 7 - this.lv || c < this.lv || c > 7 - this.lv)) {
          ctx.save();
          const pulse = 0.68 + 0.2 * Math.sin(this.t * 5 + r * 0.9 + c * 1.1);
          ctx.fillStyle = `rgba(235, 65, 20, ${pulse})`;
          ctx.fillRect(sc * S, sr * S, S + 0.5, S + 0.5);
          ctx.fillStyle = `rgba(255, 210, 60, ${0.22 + 0.14 * Math.sin(this.t * 8 + c)})`;
          ctx.fillRect(sc * S + 8, sr * S + 8, S - 16, S - 16);
          ctx.restore();
        }
      }
      ctx.font = "600 11px 'Segoe UI', Arial, sans-serif"; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
      for (let i = 0; i < 8; i++) {
        const rank = this.flip ? i + 1 : 8 - i, file = 'abcdefgh'[this.flip ? 7 - i : i];
        ctx.fillStyle = i % 2 === 0 ? DARK : LIGHT; ctx.fillText(String(rank), 4, i * S + 3);
        ctx.fillStyle = (i + 7) % 2 === 0 ? DARK : LIGHT; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'; ctx.fillText(file, i * S + S - 4, W - 5); ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      }
      const mark = (r, c, col) => { ctx.fillStyle = col; ctx.fillRect(this.X(c + 0.5) - S / 2, this.Y(r + 0.5) - S / 2, S, S); };
      if (this.last) { mark(this.last.fr, this.last.fc, 'rgba(255,235,60,.32)'); mark(this.last.tr, this.last.tc, 'rgba(255,235,60,.42)'); }
      if (this.selected) mark(this.selected[0], this.selected[1], `rgba(255,235,60,${0.45 + 0.15 * Math.sin(this.t * 6)})`);
      for (const [r, c] of this.hints) {
        const x = this.X(c + 0.5), y = this.Y(r + 0.5), occupied = [...this.pieces.values()].some((p) => p.r === r && p.c === c);
        if (occupied) circle(ctx, x, y, S / 2 - 4, null, 'rgba(220,50,40,.75)', 5); else circle(ctx, x, y, 10, 'rgba(20,20,20,.3)');
      }
      if (this.spellTargets && this.spellTargets.length) {
        const col = this.spellColor || '#ff6a4d';
        const many = this.spellTargets.length > 16;
        const al = (many ? 0.13 : 0.25) + 0.08 * Math.sin(this.t * 8);
        for (const [r, c] of this.spellTargets) {
          const x = this.X(c + 0.5) - S / 2, y = this.Y(r + 0.5) - S / 2;
          ctx.save(); ctx.fillStyle = col; ctx.globalAlpha = al; ctx.fillRect(x, y, S, S);
          ctx.globalAlpha = many ? 0.45 : 0.95; ctx.strokeStyle = col; ctx.lineWidth = many ? 1.5 : 3; ctx.strokeRect(x + 2, y + 2, S - 4, S - 4);
          ctx.restore();
        }
      }
      if (this.spellHoverRow != null) {
        const col = this.spellColor || '#ff9f43';
        const y = this.Y(this.spellHoverRow + 0.5) - S / 2;
        ctx.save(); ctx.fillStyle = col; ctx.globalAlpha = 0.28 + 0.1 * Math.sin(this.t * 10); ctx.fillRect(0, y, W, S);
        ctx.globalAlpha = 0.95; ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.strokeRect(2, y + 2, W - 4, S - 4);
        ctx.restore();
      }
      if (this.spellAoe) {
        const [ar, ac] = this.spellAoe;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          const rr = ar + dr, cc = ac + dc;
          if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
          const x = this.X(cc + 0.5) - S / 2, y = this.Y(rr + 0.5) - S / 2;
          ctx.save(); ctx.fillStyle = '#ff4a3a'; ctx.globalAlpha = 0.28; ctx.fillRect(x, y, S, S);
          ctx.globalAlpha = 0.9; ctx.strokeStyle = '#ff8a5c'; ctx.lineWidth = 2; ctx.strokeRect(x + 2, y + 2, S - 4, S - 4);
          ctx.restore();
        }
      }
    }
  }

  window.CW = Object.assign(window.CW || {}, { Renderer, drawPiece, W, S, PAL4, helpers: { rrect, circle, line, poly, ellipse, diamond, badge, drawMeteor, drawBolt, drawCrosshair, drawFallingBomb } });
})();

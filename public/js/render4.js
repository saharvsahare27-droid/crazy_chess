'use strict';
// Отрисовка игры на четверых (крестовая доска 14x14)
(function () {
  const CW = window.CW, H = CW.helpers, { rrect, circle, line, poly, ellipse, drawMeteor, drawBolt, drawCrosshair, drawFallingBomb, diamond } = H;
  const N = 14, S = 50, W = N * S;
  const COL = { r: '#ff6b5a', b: '#5a8dff', y: '#ffd23c', g: '#6bd44f' };
  const NAMES = { r: 'Красные', b: 'Синие', y: 'Жёлтые', g: 'Зелёные' };
  const STICKER_ICON = { skull: '💀', clown: '🤡', f: '🇫', fire: '🔥', clap: '👏' };
  const rand = (a, b) => a + Math.random() * (b - a);
  const valid = (r, c) => r >= 0 && c >= 0 && r < N && c < N && !((r < 3 || r > 10) && (c < 3 || c > 10));
  const pcol = (c) => (c === 'b' ? 'u' : c);
  const IDX = { r: 0, b: 1, y: 2, g: 3 };

  class Renderer4 {
    constructor(canvas) {
      this.cv = canvas; this.ctx = canvas.getContext('2d');
      this.onSound = () => {}; this.onRate = () => {};
      this.reset('r');
    }
    reset(color, layout) {
      this.layout = layout === 'field' ? 'field' : 'cross';
      if (this.layout === 'field') { this.N = 16; this.w = 16 * S; this.h = 10 * S; this.flip = color === 'y' || color === 'g'; this.valid = (r, c) => r >= 3 && r <= 12 && c >= 0 && c < 16; this.k = 0; }
      else { this.N = 14; this.w = W; this.h = W; this.flip = false; this.valid = valid; this.k = (4 - IDX[color]) % 4; }
      this.cv.width = this.w; this.cv.height = this.h;
      this.me = color;
      this.pieces = new Map(); this.parts = []; this.rings = []; this.texts = []; this.trails = []; this.decals = []; this.boats = []; this.chutes = [];
      this.mines = []; this.stars = []; this.frozen = []; this.shields = []; this.strikes = []; this.bolts = []; this.alive = ['r', 'b', 'y', 'g'];
      this.selected = null; this.hints = []; this.last = null; this.navy = null; this.bannerO = null; this.flashA = 0; this.flashC = '#fff'; this.shake = 0; this.pulse = 0; this.t = 0; this.turn = 'r';
      this.cars = []; this.bombs = []; this.planes = []; this.grav = null; this.stickers = []; this.spellTargets = []; this.spellColor = '#ffd23c'; this.spellHoverRow = null; this.spellAoe = null; this.totems = {};
    }
    // логические (строка, столбец), в том числе дробные -> пиксели
    pt(ur, uc) {
      if (this.layout === 'field') { if (this.flip) { ur = 16 - ur; uc = 16 - uc; } return [uc * S, (ur - 3) * S]; }
      for (let i = 0; i < this.k; i++) [ur, uc] = [uc, N - ur]; return [uc * S, ur * S];
    }
    sq(r, c) { return this.pt(r + 0.5, c + 0.5); }
    cell(px, py) { // пиксели -> логическая клетка
      let r = Math.floor(py / S), c = Math.floor(px / S);
      if (this.layout === 'field') { r += 3; if (this.flip) { r = 15 - r; c = 15 - c; } return this.valid(r, c) ? [r, c] : null; }
      for (let i = 0; i < (4 - this.k) % 4; i++) [r, c] = [c, N - 1 - r];
      return valid(r, c) ? [r, c] : null;
    }
    burst(x, y, n, colors, sp, size, dia) { for (let i = 0; i < n; i++) { const a = rand(0, 6.28), v = rand(sp * 0.2, sp); this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.35, 0.9), max: 0.9, c: colors[i % colors.length], s: rand(size * 0.5, size), dia }); } }
    ring(x, y, r, col, life, lw) { this.rings.push({ x, y, r, col, life, max: life, lw: lw || 4 }); }
    float(x, y, text, col, size) { this.texts.push({ x, y, text, col, size: size || 18, life: 1.3, max: 1.3 }); }
    banner(text, col) { this.bannerO = { text, col, life: 2.1, max: 2.1 }; }
    flash(col, a) { this.flashA = a; this.flashC = col; }

    applySnap(m) {
      this.turn = m.turn; this.alive = m.alive;
      const seen = new Set();
      for (const [id, r, c, color, kind, ctl, rev, kills, berserk] of m.p) {
        seen.add(id); const [x, y] = this.sq(r, c); let p = this.pieces.get(id);
        if (!p) { p = { x, y, s: 0.2 }; this.pieces.set(id, p); }
        Object.assign(p, { r, c, color, kind, ctl: ctl || color, tx: x, ty: y, revived: !!rev, kills: kills || 0, berserk: !!berserk });
      }
      for (const id of [...this.pieces.keys()]) if (!seen.has(id)) this.pieces.delete(id);
      this.mines = m.m; this.stars = m.y; this.frozen = m.z.map(([r, c, left]) => ({ r, c, left })); this.shields = m.h.map(([r, c, left]) => ({ r, c, left }));
      this.strikes = m.k.map(([type, r, c, left, total]) => ({ type, r, c, left, total }));
      this.cars = (m.c || []).map(([x, row, d]) => ({ x, row, d }));
      this.planes = (m.a || []).map(([x, row, d]) => ({ x, row, d }));
      this.bombs = (m.b || []).map(([r, c, left]) => ({ r, c, left }));
      this.grav = m.grav || null;
      this.totems = m.tot || {};
      for (const e of m.ev) this.event(e);
    }
    event(e) {
      const [kind] = e;
      if (kind === 'move') {
        const [x1, y1] = this.pt(e[1], e[2]), [x2, y2] = this.pt(e[3], e[4]);
        this.last = { a: [Math.floor(e[1]), Math.floor(e[2])], b: [Math.floor(e[3]), Math.floor(e[4])] };
        this.trails.push({ x1, y1, x2, y2, life: 0.4, max: 0.4, cap: !!e[5] });
        if (e[5]) { this.ring(x2, y2, 40, 'rgba(255,255,255,.9)', 0.4, 3); this.shake = Math.max(this.shake, 0.08); }
        this.onSound(e[5] ? 'capture' : 'move');
      } else if (kind === 'kill') {
        const [x, y] = this.pt(e[2], e[1]); const pal = CW.PAL4[pcol(e[3])];
        this.burst(x, y, 16, [pal[0], pal[1], '#fff'], 220, 4.5); if (e[4] === 'Q' || e[4] === 'R') this.ring(x, y, 52, 'rgba(255,210,60,.9)', 0.5, 4);
        this.onSound('kill');
      } else if (kind === 'inherit') {
        const [x, y] = this.pt(e[2], e[1]); this.ring(x, y, 34, 'rgba(255,255,255,.85)', 0.5, 3); this.burst(x, y, 6, [COL[e[3]], '#fff'], 120, 3);
      } else if (kind === 'out') {
        const ally = this.layout === 'field' ? { r: 'b', b: 'r', y: 'g', g: 'y' }[e[1]] : { r: 'y', y: 'r', b: 'g', g: 'b' }[e[1]];
        const hasAlly = this.teams && this.alive.includes(ally);
        this.banner(`${NAMES[e[1]]} выбыли!` + (hasAlly ? ' Армию забирает союзник' : ''), COL[e[1]]); this.flash(COL[e[1]], 0.3); this.shake = 0.4; this.onSound('boom');
      } else if (kind === 'boom') {
        const [x, y] = this.pt(e[2], e[1]); this.burst(x, y, 44, ['#ff8c1e', '#ffdc50', '#5a5a5a', '#e63c1e'], 340, 7); this.shake = 0.3; this.ring(x, y, 90, 'rgba(255,170,60,.9)', 0.5, 6); this.decals.push({ x, y, r: 40, life: 6, max: 6 }); this.onSound('boom');
      } else if (kind === 'hit') {
        const [x, y] = this.pt(e[2], e[1]); this.burst(x, y, 26, ['#ff8c1e', '#ffdc50', '#5a5a5a'], 260, 5); this.ring(x, y, 52, 'rgba(255,170,60,.9)', 0.4, 4); this.shake = Math.max(this.shake, 0.18); this.decals.push({ x, y, r: 24, life: 5, max: 5 }); this.onSound('hit');
      } else if (kind === 'meteor') {
        const [x, y] = this.pt(e[2], e[1]); this.burst(x, y, 90, ['#ff8c1e', '#ffdc50', '#5a3a22', '#e63c1e', '#fff'], 520, 9); this.shake = 0.7; this.ring(x, y, 150, 'rgba(255,200,80,.95)', 0.7, 8); this.flash('#ffd9a0', 0.5); this.decals.push({ x, y, r: 70, life: 8, max: 8 }); this.onSound('meteor');
      } else if (kind === 'bolt') {
        const [x, y] = this.pt(e[2], e[1]), pts = [[x + rand(-30, 30), -10]]; for (let i = 1; i < 7; i++) pts.push([x + rand(-24, 24) * (1 - i / 7), -10 + (y + 10) * i / 7]); pts.push([x, y]);
        this.bolts.push({ pts, life: 0.3, max: 0.3 }); this.burst(x, y, 26, ['#bcd8ff', '#fff', '#7aa8ff'], 320, 4); this.ring(x, y, 60, 'rgba(160,200,255,.95)', 0.45, 5); this.flash('#cfe2ff', 0.4); this.shake = Math.max(this.shake, 0.25); this.onSound('thunder');
      } else if (kind === 'warn') { this.onSound(e[3] === 'meteor' ? 'whistle' : 'charge'); if (e[3] === 'meteor') this.banner('☄ МЕТЕОРИТ!', '#ffa23a'); }
      else if (kind === 'upgrade') { const [x, y] = this.pt(e[2], e[1]); this.ring(x, y, 48, 'rgba(255,225,80,.95)', 0.6, 4); this.burst(x, y, 16, ['#ffd23c', '#fff6b0'], 200, 4); this.onSound('upgrade'); }
      else if (kind === 'portal') { for (const [a, b] of [[e[2], e[1]], [e[4], e[3]]]) { const [x, y] = this.pt(b, a); this.burst(x, y, 14, ['#a05bff', '#6ad0ff', '#fff'], 180, 4); this.ring(x, y, 44, 'rgba(160,100,255,.9)', 0.55, 4); } this.onSound('portal'); }
      else if (kind === 'ufo') { for (const [a, b] of [[e[2], e[1]], [e[4], e[3]]]) { const [x, y] = this.pt(b, a); this.ring(x, y, 50, 'rgba(160,255,200,.9)', 0.7, 4); this.burst(x, y, 12, ['#a0ffc8', '#fff'], 160, 3.5); } this.banner('🛸 НЛО!', '#a0ffc8'); this.onSound('ufo'); }
      else if (kind === 'shield') { const [x, y] = this.pt(e[2], e[1]); this.ring(x, y, 50, 'rgba(110,220,255,.95)', 0.6, 4); this.float(x, y - 40, '🛡 ЩИТ', '#9be8ff', 16); this.onSound('shield'); }
      else if (kind === 'shieldhit') { const [x, y] = this.pt(e[2], e[1]); this.ring(x, y, 44, 'rgba(110,220,255,.95)', 0.35, 5); this.onSound('clang'); }
      else if (kind === 'freeze') { const [x, y] = this.pt(e[2], e[1]); this.burst(x, y, 20, ['#bfeaff', '#fff', '#7cc8f0'], 200, 4); this.ring(x, y, 54, 'rgba(150,220,255,.95)', 0.6, 4); this.float(x, y - 40, 'ЗАМОРОЗКА ❄', '#bfeaff', 16); this.onSound('freeze'); }
      else if (kind === 'evolve') { const [x, y] = this.pt(e[2], e[1]); this.burst(x, y, 24, ['#ffd23c', '#7dff7a', '#7ad9ff', '#ff7ad9'], 240, 4.5); this.ring(x, y, 54, 'rgba(255,225,80,.95)', 0.6, 4); this.float(x, y - 42, '🧬 ЭВОЛЮЦИЯ!', '#b6ff8a', 16); this.onSound('upgrade'); }
      else if (kind === 'minespawn') { const [x, y] = this.pt(e[2], e[1]); this.ring(x, y, 30, 'rgba(255,90,70,.9)', 0.5, 3); this.onSound('click'); }
      else if (kind === 'starspawn') { const [x, y] = this.pt(e[2], e[1]); this.ring(x, y, 40, 'rgba(255,225,80,.95)', 0.6, 4); this.onSound('sparkle'); }
      else if (kind === 'star') { const [x, y] = this.pt(e[2], e[1]); this.burst(x, y, 24, ['#ffd23c', '#fff6b0', '#fff'], 280, 5); this.ring(x, y, 70, 'rgba(255,225,80,.95)', 0.6, 5); this.float(x, y - 40, '⭐ ХОД ЕЩЁ РАЗ!', '#ffe45a', 18); this.onSound('bonus'); }
      else if (kind === 'defect') { const [x, y] = this.pt(e[2], e[1]); this.ring(x, y, 50, 'rgba(190,110,255,.95)', 0.7, 5); this.burst(x, y, 18, ['#c58bff', '#fff', '#ff7ad9'], 200, 4.5); this.float(x, y - 42, 'ПЕРЕБЕЖЧИК!', '#d9a6ff', 17); this.banner('🕵 Фигура сменила сторону!', '#c58bff'); this.onSound('defect'); }
      else if (kind === 'party') { this.banner('🎉 ДИСКОТЕКА!', '#ff7ad9'); this.flash('#ff9bf0', 0.25); this.onSound('party'); for (let i = 0; i < 100; i++) this.parts.push({ x: rand(0, this.w), y: rand(-60, 20), vx: rand(-40, 40), vy: rand(120, 300), life: rand(1.2, 2.2), max: 2.2, c: ['#ff5a8a', '#ffd23c', '#5ad1ff', '#8fe24f', '#c58bff'][i % 5], s: rand(3.5, 7), dia: true }); }
      else if (kind === 'timewarp') { this.banner('⏳ СБОЙ ВРЕМЕНИ — ход переходит!', '#7ad9ff'); this.flash('#7ad9ff', 0.25); this.onSound('warp'); }
      else if (kind === 'normandy') { this.navy = { life: 6.4, max: 6.4 }; this.banner('⚓ ВЫСАДКА В НОРМАНДИИ!', '#9fd0e8'); this.shake = 0.3; this.onSound('horn'); }
      else if (kind === 'shellwarn') this.onSound('naval');
      else if (kind === 'land') {
        const [x, y] = this.pt(e[2], e[1]); const q = [...this.pieces.values()].find((p) => p.tx === x && p.ty === y); if (q) q.hide = this.t + 1.3;
        const dx = (x - this.w / 2) * (this.h / this.w), dy = y - this.h / 2, horiz = this.layout === 'field' ? false : Math.abs(dx) > Math.abs(dy), sx = horiz ? (dx > 0 ? this.w + 40 : -40) : x, sy = horiz ? y : (dy > 0 ? this.h + 40 : -40);
        this.boats.push({ sx, sy, x, y, t: 0, dur: 1.4, ang: Math.atan2(y - sy, x - sx) + Math.PI / 2 }); this.onSound('whoosh');
      } else if (kind === 'rate') {
        const [x, y] = this.pt(e[2], e[1]), code = e[4], phrase = CW.funny ? CW.funny(code) : '';
        this.onRate({ color: e[3], code, phrase, fr: e[5], fc: e[6], tr: e[7], tc: e[8], kind: e[9], cap: !!e[10] });
        const col = { best: '#7fc241', good: '#9aa88a', inaccuracy: '#e0b02e', mistake: '#ee8a2c', great: '#9cf27a', brilliant: '#6ff3ff', blunder: '#ff7a6a' }[code];
        if (code === 'brilliant' || code === 'blunder') { this.ring(x, y, 60, col, 0.6, 5); this.flash(col, 0.25); this.burst(x, y, 20, [col, '#fff'], 260, 4.5, true); this.shake = Math.max(this.shake, 0.2); this.onSound(code); }
        else if (code === 'great') { this.ring(x, y, 50, col, 0.5, 4); this.onSound('great'); } else if (code === 'mistake' || code === 'inaccuracy') this.ring(x, y, 36, col, 0.4, 3);
        if (phrase && code !== 'good') this.float(x, y - 44, phrase, col, 16);
      } else if (kind === 'streak') { const [x, y] = this.pt(e[2], e[1]); this.ring(x, y, 70, 'rgba(255,150,50,.95)', 0.8, 6); this.burst(x, y, 26, ['#ffb347', '#ff6a3c', '#ffe08a'], 300, 5); this.banner('🔥 СЕРИЯ — король под щитом!', '#ffb347'); this.onSound('bonus');
      } else if (kind === 'timeout') { this.onSound('timeout'); this.float(this.w / 2, 40, `${NAMES[e[1]]}: время вышло!`, COL[e[1]], 18); }
      else if (kind === 'bonus') { /* звук сыгран */ }
      else if (kind === 'card') { if (e[1] === this.me) { this.banner('🃏 Новая карта!', '#ffd23c'); this.onSound('sparkle'); } }
      else if (kind === 'cardfull') { if (e[1] === this.me) this.float(this.w / 2, this.h - 32, 'Рука заполнена!', '#ff9a6b', 16); }
      else if (kind === 'soul') { const [x, y] = this.pt(e[2], e[1]); this.float(x, y - 30, `+${e[4]} 🔮`, '#d9a6ff', 16); }
      else if (kind === 'upg') { this.banner(e[1] === this.me ? '🌳 Прокачка изучена!' : `${NAMES[e[1]]} прокачались!`, COL[e[1]]); this.onSound('upgrade'); }
      else if (kind === 'totem') { const [x, y] = this.pt(e[2], e[1]); this.ring(x, y, 70, '#ffd23c', 0.8, 6); this.banner('🛡 ТОТЕМ СПАС КОРОЛЯ!', '#ffd23c'); this.onSound('bonus'); }
      else if (kind === 'bonusready') { if (e[1] === this.me) this.banner('⏳ Ход ещё раз!', '#7ad9ff'); this.onSound('warp'); }
      else if (kind === 'revive') { const [x, y] = this.pt(e[2], e[1]); this.ring(x, y, 54, '#5affa0', 0.6, 5); this.burst(x, y, 18, ['#5affa0', '#fff'], 180, 4); this.onSound('revive'); }
      else if (kind === 'salvage') { if (e[1] === this.me) { this.float(this.w / 2, this.h - 32, `+${e[2] || 1} 🔮 за карту`, '#d9a6ff', 16); this.onSound('salvage'); } }
      else if (kind === 'sacrifice') { const [x, y] = this.pt(e[2], e[1]); this.burst(x, y, 18, ['#ff453a', '#c58bff'], 200, 4); this.onSound('sacrifice'); }
      else if (kind === 'combo') { if (e[1] === this.me) { this.banner(`🔥 КОМБО ×${e[2]}!`, '#ff9f43'); this.onSound('combo'); } }
      else if (kind === 'car') { this.banner('🚗 БОЛИД!', '#ff8a5c'); this.onSound('car'); }
      else if (kind === 'swap') { const [x, y] = this.pt(e[4], e[3]); this.ring(x, y, 50, '#ffd23c', 0.5, 4); this.onSound('portal'); }
      else if (kind === 'clone') { const [x, y] = this.pt(e[2], e[1]); this.ring(x, y, 48, '#7ad9ff', 0.5, 4); this.onSound('clone'); }
      else if (kind === 'steal') { this.banner(`${NAMES[e[1]]}: карманник!`, '#c58bff'); this.onSound('steal'); }
      else if (kind === 'reflectset') { if (e[1] === this.me) { this.banner('🪞 Отражение активно!', '#7ce0ff'); this.onSound('reflect'); } }
      else if (kind === 'reflect') { this.banner('🪞 ОТРАЖЕНИЕ!', '#7ce0ff'); this.onSound('reflect'); }
      else if (kind === 'tax') { this.banner(`💸 ${NAMES[e[1]]} собрали налог (+${e[3]} 🔮)`, '#ffd23c'); this.onSound('steal'); }
      else if (kind === 'berserk') { const [x, y] = this.pt(e[2], e[1]); this.ring(x, y, 52, '#ff453a', 0.5, 5); this.onSound('combo'); }
      else if (kind === 'emp') { this.banner(`📡 ${NAMES[e[1]]}: ЭМИ!`, '#7ad9ff'); this.onSound('emp'); }
      else if (kind === 'armageddon') { this.banner('☄☄☄ АРМАГЕДДОН!', '#ffd23c'); this.onSound('craft'); }
      else if (kind === 'throne') { this.banner('👑 ТРОН БЕССМЕРТНЫХ!', '#7affb2'); this.onSound('revive'); }
      else if (kind === 'mythic') { if (e[1] === this.me) { this.banner('✨ МИФИЧЕСКАЯ КАРТА!', '#ffd23c'); this.onSound('craft'); } }
      else if (kind === 'veteran') { const [x, y] = this.pt(e[2], e[1]); this.ring(x, y, 54, '#ffd23c', 0.6, 5); this.onSound('upgrade'); }
      else if (kind === 'gift') { this.banner(e[3] === 'shield' ? `🤝 ${NAMES[e[1]]} подарили щит ${NAMES[e[2]]}!` : `🤝 ${NAMES[e[1]]} передали 1 🔮 ${NAMES[e[2]]}!`, '#8fd14f'); this.onSound('sparkle'); }
      else if (kind === 'sticker') { const [x, y] = this.pt(e[2], e[1]); this.stickers.push({ x, y, icon: STICKER_ICON[e[3]] || '😀', life: 2.6, max: 2.6 }); this.onSound('sticker'); }
      else if (kind === 'evcard') { if (e[1] === this.me) { this.banner('🌪 ВЫПАЛА ИВЕНТ-КАРТА!', '#ff9f43'); this.flash('#ff9f43', 0.25); this.onSound('evdrop'); } }
      else if (kind === 'evsteal') { this.banner(`🧤 ${NAMES[e[1]]} стащили ИВЕНТ-карту!`, '#ff9f43'); this.onSound('steal'); }
      else if (kind === 'plane') { this.banner('✈ ВОЗДУШНЫЙ УДАР!', '#ff6a4d'); this.onSound('plane'); }
      else if (kind === 'risen') { this.banner('☠ ВОССТАНИЕ МЕРТВЕЦОВ!', '#7affb2'); this.onSound('revive'); }
      else if (kind === 'gravwarn') { const lbl = { up: 'ВВЕРХ ⬆', down: 'ВНИЗ ⬇', left: 'ВЛЕВО ⬅', right: 'ВПРАВО ➡' }[e[1]] || e[1]; this.banner(`🧲 ГРАВИТАЦИЯ: ${lbl}!`, '#ffd23c'); this.onSound('gravity'); }
      else if (kind === 'gravity') { this.shake = Math.max(this.shake, 0.45); this.onSound('gravity'); }
    }
    update(dt) {
      this.t += dt; this.shake = Math.max(0, this.shake - dt); this.flashA = Math.max(0, this.flashA - dt * 1.6);
      for (const p of this.pieces.values()) { const f = Math.min(1, dt * 14); p.x += (p.tx - p.x) * f; p.y += (p.ty - p.y) * f; p.s = Math.min(1, (p.s ?? 1) + dt * 5); }
      for (const q of this.parts) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.97; q.vy += q.dia ? 120 * dt : 60 * dt; }
      this.parts = this.parts.filter((q) => q.life > 0);
      for (const arr of ['rings', 'texts', 'trails', 'decals', 'bolts', 'stickers']) { for (const o of this[arr]) o.life -= dt; this[arr] = this[arr].filter((o) => o.life > 0); }
      for (const c of this.cars) c.x += c.d * 8 * dt;
      for (const pl of this.planes) pl.x += pl.d * 7 * dt;
      for (const b of this.bombs) b.left -= dt;
      for (const b of this.boats) b.t += dt; this.boats = this.boats.filter((b) => b.t < b.dur + 0.5);
      for (const k of this.strikes) k.left -= dt;
      if (this.navy) { this.navy.life -= dt; if (this.navy.life <= 0) this.navy = null; }
      if (this.bannerO) { this.bannerO.life -= dt; if (this.bannerO.life <= 0) this.bannerO = null; }
    }
    drawBoard(ctx) {
      ctx.fillStyle = '#0d150b'; ctx.fillRect(0, 0, this.w, this.h);
      for (let r = 0; r < this.N; r++) for (let c = 0; c < this.N; c++) {
        if (!this.valid(r, c)) continue; const [x, y] = this.pt(r, c), [x2, y2] = this.pt(r + 1, c + 1), px = Math.min(x, x2), py = Math.min(y, y2);
        ctx.fillStyle = (r + c) % 2 ? '#769656' : '#eeeed2'; ctx.fillRect(px, py, S, S);
        const z = this.layout === 'field' ? (r >= 11 ? (c < 8 ? 'r' : 'b') : r <= 4 ? (c < 8 ? 'y' : 'g') : null) : r >= 12 && c >= 3 && c <= 10 ? 'r' : r <= 1 && c >= 3 && c <= 10 ? 'y' : c <= 1 && r >= 3 && r <= 10 ? 'b' : c >= 12 && r >= 3 && r <= 10 ? 'g' : null;
        if (z) { ctx.globalAlpha = 0.24; ctx.fillStyle = COL[z]; ctx.fillRect(px, py, S, S); ctx.globalAlpha = 1; }
      }
      const mark = (r, c, col) => { const [x, y] = this.pt(r, c), [x2, y2] = this.pt(r + 1, c + 1); ctx.fillStyle = col; ctx.fillRect(Math.min(x, x2), Math.min(y, y2), S, S); };
      if (this.last) { mark(this.last.a[0], this.last.a[1], 'rgba(255,235,60,.3)'); mark(this.last.b[0], this.last.b[1], 'rgba(255,235,60,.42)'); }
      if (this.selected) mark(this.selected[0], this.selected[1], `rgba(255,235,60,${0.5 + 0.15 * Math.sin(this.t * 6)})`);
    }
    draw() {
      const ctx = this.ctx; ctx.clearRect(0, 0, this.w, this.h); ctx.save();
      if (this.shake > 0) ctx.translate(rand(-4, 4) * this.shake * 3, rand(-4, 4) * this.shake * 3);
      this.drawBoard(ctx);
      for (const d of this.decals) { ctx.globalAlpha = Math.min(1, d.life / d.max) * 0.5; ellipse(ctx, d.x, d.y, d.r, d.r * 0.85, '#15110e'); }
      ctx.globalAlpha = 1;
      for (const h of this.hints) { const [x, y] = this.sq(h[0], h[1]); const cap = [...this.pieces.values()].some((p) => p.r === h[0] && p.c === h[1]); if (cap) circle(ctx, x, y, S * 0.44, null, 'rgba(220,60,40,.85)', 4); else circle(ctx, x, y, S * 0.15, 'rgba(0,0,0,.28)'); }
      if (this.spellTargets && this.spellTargets.length) {
        const col = this.spellColor || '#ffd23c', many = this.spellTargets.length > 24, al = (many ? 0.14 : 0.28) + 0.08 * Math.sin(this.t * 8);
        for (const [r, c] of this.spellTargets) {
          const [x1, y1] = this.pt(r, c), [x2, y2] = this.pt(r + 1, c + 1), px = Math.min(x1, x2), py = Math.min(y1, y2);
          ctx.save(); ctx.fillStyle = col; ctx.globalAlpha = al; ctx.fillRect(px, py, S, S);
          ctx.globalAlpha = many ? 0.5 : 0.95; ctx.strokeStyle = col; ctx.lineWidth = many ? 1.5 : 2.5; ctx.strokeRect(px + 2, py + 2, S - 4, S - 4); ctx.restore();
        }
      }
      if (this.spellHoverRow != null) {
        const [, y1] = this.pt(this.spellHoverRow, 0), [, y2] = this.pt(this.spellHoverRow + 1, 0), py = Math.min(y1, y2);
        ctx.save(); ctx.fillStyle = this.spellColor || '#ff8a5c'; ctx.globalAlpha = 0.26; ctx.fillRect(0, py, this.w, S); ctx.restore();
      }
      for (const m of this.mines) { const [x, y] = this.sq(m[0], m[1]), bl = Math.floor(this.t * 3) % 2 === 0; ctx.save(); ctx.translate(x, y); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; line(ctx, Math.cos(a) * 8, Math.sin(a) * 8, Math.cos(a) * 15, Math.sin(a) * 15, '#2b2b30', 3.5); } circle(ctx, 0, 0, 10, '#3a3a40', '#16161a', 2); circle(ctx, 0, 0, 4, bl ? '#ff4a3a' : '#7a1f18'); ctx.restore(); }
      for (const st of this.stars) { const [x, y] = this.sq(st[0], st[1]), pr = 1 + 0.12 * Math.sin(this.t * 5); ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(this.t * 2) * 0.25); ctx.scale(pr, pr); ctx.shadowColor = '#ffd23c'; ctx.shadowBlur = 14; ctx.beginPath(); for (let i = 0; i < 10; i++) { const rr = i % 2 ? 8 : 19, an = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); } ctx.closePath(); ctx.fillStyle = '#ffd23c'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff3b0'; ctx.stroke(); ctx.restore(); }
      for (const k of this.strikes) { const [x, y] = this.sq(k.r, k.c), prog = 1 - Math.max(0, k.left) / k.total; drawCrosshair(ctx, x, y, k.type === 'meteor' ? S * 0.9 : S * 0.45, prog, k.type === 'bolt' ? '#9cc4ff' : '#ff5a3c'); }
      for (const tr of this.trails) { const a = tr.life / tr.max, g = ctx.createLinearGradient(tr.x1, tr.y1, tr.x2, tr.y2); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, tr.cap ? `rgba(255,120,80,${0.55 * a})` : `rgba(255,255,255,${0.4 * a})`); ctx.strokeStyle = g; ctx.lineWidth = 12 * a + 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(tr.x1, tr.y1); ctx.lineTo(tr.x2, tr.y2); ctx.stroke(); }
      const list = [...this.pieces.values()].sort((a, b) => a.y - b.y);
      for (const p of list) {
        if (p.hide && this.t < p.hide) continue;
        const sel = this.selected && this.selected[0] === p.r && this.selected[1] === p.c;
        if (p.kills >= 1) circle(ctx, p.x, p.y + 2, S * 0.43, null, p.kills >= 3 ? '#ffd23c' : p.kills === 2 ? '#d7e0ea' : '#cd7f32', 2);
        if (p.berserk) circle(ctx, p.x, p.y, S * 0.45, 'rgba(255,65,50,.22)', '#ff453a', 2.5);
        if (p.revived) circle(ctx, p.x, p.y, S * 0.4, 'rgba(90,255,160,.12)', 'rgba(90,255,160,.6)', 1.5);
        if (p.kind === 'K' && this.totems && this.totems[p.color]) circle(ctx, p.x, p.y, S * 0.46, 'rgba(255,210,60,.16)', '#ffd23c', 2.5);
        CW.drawPiece(ctx, p.kind, pcol(p.color), p.x, p.y, S * 0.94 * Math.min(1, p.s ?? 1), { lift: sel });
        if (p.ctl && p.ctl !== p.color) circle(ctx, p.x + S * 0.3, p.y + S * 0.3, 6, COL[p.ctl], '#fff', 2);
      }
      for (const b of this.bombs) {
        const [x, y] = this.sq(b.r, b.c), bl = Math.floor(Math.max(b.left, 0) * 10) % 2 === 0;
        circle(ctx, x, y + 3, 12, '#19191c', bl ? '#e63228' : '#444', 2); circle(ctx, x + 8, y - 10, 4, bl ? '#ffd23c' : '#ff781e');
      }
      for (const car of this.cars) {
        const [x, y] = this.pt(car.row + 0.5, car.x);
        rrect(ctx, x - 38, y - 18, 76, 36, 12, '#fafafa', '#222', 2); rrect(ctx, x - 12, y - 13, 24, 26, 6, '#1a1a22');
      }
      for (const pl of this.planes) {
        const [x, y] = this.pt(pl.row + 0.5, pl.x), fd = this.flip ? -pl.d : pl.d;
        ctx.save(); ctx.translate(x, y - 18); ctx.scale(fd, 1);
        ellipse(ctx, 0, 0, 42, 10, '#9aa5b3');
        poly(ctx, [[-4, 3], [-20, 30], [-6, 30], [16, 4]], '#7d8896', '#2b3038', 1.8);
        poly(ctx, [[-4, -3], [-20, -28], [-6, -28], [16, -4]], '#8b95a3', '#2b3038', 1.8);
        ellipse(ctx, 18, -3, 10, 5, '#7fd0ff'); ctx.restore();
      }
      if (this.grav) {
        const dir = this.grav[0], ang = dir === 'right' ? 0 : dir === 'down' ? Math.PI / 2 : dir === 'left' ? Math.PI : -Math.PI / 2;
        ctx.save(); ctx.translate(this.w / 2, this.h / 2); ctx.rotate(ang); ctx.globalAlpha = 0.72;
        const sh = Math.sin(this.t * 14) * 14;
        for (const off of [-100, 0, 100]) { ctx.save(); ctx.translate(off + sh, 0); poly(ctx, [[-20, -26], [22, 0], [-20, 26], [-8, 0]], '#ffd23c', '#000', 3); ctx.restore(); }
        ctx.restore();
      }
      for (const f of this.frozen) { const [x, y] = this.sq(f.r, f.c); ctx.save(); ctx.globalAlpha = Math.min(1, f.left / 2) * 0.9; rrect(ctx, x - S * 0.4, y - S * 0.44, S * 0.8, S * 0.88, 9, 'rgba(160,220,255,.55)', '#e9f9ff', 2); line(ctx, x - 12, y - 14, x + 2, y + 2, 'rgba(255,255,255,.8)', 1.5); line(ctx, x + 2, y + 2, x + 14, y - 6, 'rgba(255,255,255,.8)', 1.5); ctx.font = '700 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText('❄', x + S * 0.26, y - S * 0.26); ctx.restore(); }
      for (const h of this.shields) { const [x, y] = this.sq(h.r, h.c), a = Math.min(1, h.left / 2), pr = 1 + 0.04 * Math.sin(this.t * 6); ctx.save(); ctx.globalAlpha = 0.9 * a; ctx.translate(x, y - 2); ctx.scale(pr, pr); const g = ctx.createRadialGradient(0, 0, 10, 0, 0, 28); g.addColorStop(0, 'rgba(120,220,255,.05)'); g.addColorStop(1, 'rgba(120,220,255,.45)'); circle(ctx, 0, 0, 28, g, 'rgba(190,240,255,.95)', 2); ctx.restore(); }
      for (const k of this.strikes) { const [x, y] = this.sq(k.r, k.c), kk = Math.max(0, k.left) / k.total; if (k.type === 'meteor') drawMeteor(ctx, x, y, kk); else if (k.type === 'air') drawFallingBomb(ctx, x, y, kk); }
      for (const b of this.boats) {
        const k = Math.min(1, b.t / b.dur), e2 = 1 - Math.pow(1 - k, 2), x = b.sx + (b.x - b.sx) * e2, y = b.sy + (b.y - b.sy) * e2, out = b.t > b.dur ? Math.min(1, (b.t - b.dur) / 0.5) : 0;
        ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(x, y); ctx.rotate(b.ang);
        if (k < 1) for (let i = 1; i < 5; i++) { ctx.globalAlpha = (1 - out) * (0.45 - i * 0.08); ellipse(ctx, 0, i * 12, 10 + i * 3, 4, '#fff'); }
        ctx.globalAlpha = 1 - out; poly(ctx, [[-17, 20], [17, 20], [20, -4], [0, -24], [-20, -4]], '#6f7a54', '#2a3020', 2);
        for (let i = -1; i <= 1; i++) { circle(ctx, i * 8, 6, 4.5, '#8a9a58', '#2a3020', 1.5); circle(ctx, i * 8, 4, 3, '#5b6a3a', '#2a3020', 1.5); } ctx.restore();
      }
      for (const b of this.bolts) drawBolt(ctx, b.pts, Math.min(1, b.life / b.max * 1.6));
      for (const q of this.parts) { ctx.globalAlpha = Math.max(0, Math.min(1, q.life / q.max)); if (q.dia) diamond(ctx, q.x, q.y, Math.max(1, q.s * (q.life / q.max + 0.3)), q.c); else circle(ctx, q.x, q.y, Math.max(0.5, q.s * (q.life / q.max + 0.3)), q.c); }
      ctx.globalAlpha = 1;
      for (const r of this.rings) { const k = 1 - r.life / r.max; ctx.save(); ctx.globalAlpha = 1 - k; ctx.strokeStyle = r.col; ctx.lineWidth = r.lw * (1 - k * 0.6); ctx.beginPath(); ctx.arc(r.x, r.y, r.r * (0.2 + 0.8 * Math.sin(k * Math.PI / 2)), 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
      for (const t of this.texts) { const k = 1 - t.life / t.max, x = Math.min(this.w - 80, Math.max(80, t.x)); ctx.save(); ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1; ctx.font = `800 ${t.size}px 'Segoe UI', Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(t.text, x, t.y - k * 26); ctx.fillStyle = t.col; ctx.fillText(t.text, x, t.y - k * 26); ctx.restore(); }
      if (this.navy) {
        const k = 1 - this.navy.life / this.navy.max, al = Math.min(1, k / 0.1, this.navy.life / 0.6); ctx.save(); ctx.globalAlpha = al * 0.9;
        const w = this.w, h = this.h, bands = [[0, 0, w, 46, 0, 0, 0, 46], [0, h - 46, w, 46, 0, h, 0, h - 46], [0, 0, 46, h, 0, 0, 46, 0], [w - 46, 0, 46, h, w, 0, w - 46, 0]];
        for (const [x, y, w, h, gx0, gy0, gx1, gy1] of bands) { const g = ctx.createLinearGradient(gx0, gy0, gx1, gy1); g.addColorStop(0, 'rgba(20,70,120,.92)'); g.addColorStop(1, 'rgba(20,70,120,0)'); ctx.fillStyle = g; ctx.fillRect(x, y, w, h); }
        for (let i = 0; i < 14; i++) { const wx = ((i * 60 + this.t * 40) % (this.w + 60)) - 30; for (const wy of [10 + (i % 3) * 9, this.h - 10 - (i % 3) * 9]) { ctx.beginPath(); ctx.ellipse(wx, wy, 20, 3, 0, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 1.5; ctx.stroke(); } }
        ctx.restore();
      }
      ctx.restore();
      for (const st of this.stickers) {
        const k = 1 - st.life / st.max;
        ctx.save(); ctx.translate(st.x, st.y - k * 24); ctx.globalAlpha = k > 0.72 ? (1 - k) / 0.28 : 1;
        ctx.font = '900 34px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(st.icon, 0, 0); ctx.restore();
      }
      if (this.flashA > 0) { ctx.globalAlpha = Math.min(0.6, this.flashA); ctx.fillStyle = this.flashC; ctx.fillRect(0, 0, this.w, this.h); ctx.globalAlpha = 1; }
      if (this.bannerO) {
        const b = this.bannerO, k = 1 - b.life / b.max, a = k < 0.1 ? k / 0.1 : k > 0.8 ? (1 - k) / 0.2 : 1; ctx.save(); ctx.globalAlpha = a; ctx.font = "900 26px 'Segoe UI', Arial, sans-serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const tw = ctx.measureText(b.text).width + 44; rrect(ctx, this.w / 2 - tw / 2, 14, tw, 46, 23, 'rgba(10,14,8,.8)', b.col, 3); ctx.fillStyle = b.col; ctx.fillText(b.text, this.w / 2, 38); ctx.restore();
      }
    }
  }
  CW.Renderer4 = Renderer4; CW.COL4 = COL; CW.NAMES4 = NAMES;
})();

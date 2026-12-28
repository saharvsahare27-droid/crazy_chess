'use strict';
// Серверный движок ChessWow: правила, хаотичные события, бот. Всё считает сервер.
const BACK = 'RNBQKBNR';
const TURN_TIME = 15;          // секунд на ход: не успел - ходит случайно
const MAX_AFK = 3;             // столько случайных ходов подряд - и поражение
const VAL = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
const MAX_GAME = 900;          // 15 минут - ничья
const r2 = (x) => Math.round(x * 100) / 100;
const other = (c) => (c === 'w' ? 'b' : 'w');
const inb = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const pick = (a) => a[Math.floor(Math.random() * a.length)];

const SPELLS = [
  { type: 'meteor', w: 3, target: 'enemy' },
  { type: 'bolt', w: 2, target: 'enemy' },
  { type: 'freeze', w: 2, target: 'enemy' },
  { type: 'shield', w: 2, target: 'ally' },
  { type: 'mine', w: 2, target: 'empty' },
  { type: 'evolve', w: 2, target: 'ally' },
  { type: 'paradrop', w: 2, target: 'empty' },
  { type: 'defect', w: 1, target: 'enemy' },
  { type: 'portal', w: 1, target: 'instant' },
  { type: 'timewarp', w: 1, target: 'instant' },
];
const SPELL_W = SPELLS.reduce((s, x) => s + x.w, 0);
function pickSpell() {
  let r = Math.random() * SPELL_W;
  for (const sp of SPELLS) { r -= sp.w; if (r <= 0) return sp; }
  return SPELLS[0];
}
const TREE_NODES = {
  blood_1: { cost: 2, req: null },
  blood_2: { cost: 5, req: 'blood_1' },
  blood_3: { cost: 9, req: 'blood_2' },
  magic_1: { cost: 2, req: null },
  magic_2: { cost: 5, req: 'magic_1' },
  magic_3: { cost: 8, req: 'magic_2' },
  guard_1: { cost: 2, req: null },
  guard_2: { cost: 5, req: 'guard_1' },
  guard_3: { cost: 10, req: 'guard_2' },
};

class Match {
  constructor(mode, level) {
    this.level = level || 2;                // сложность бота: 1 лёгкий, 2 нормальный, 3 сильный
    this.mode = mode;                       // 'pvp' | 'bot'
    this.board = new Array(64).fill(null);
    this.pieces = new Map();
    this.obst = new Map();                  // key -> {type, until, next}
    this.items = new Set();                 // key (молотки)
    this.cars = []; this.corgis = []; this.shots = []; this.guns = []; this.bombs = [];
    this.planes = []; this.strikes = [];
    this.stars = new Set(); this.mines = new Set(); this.bonus = false;
    this.events = [];
    this.nextId = 1;
    this.t = 0;
    this.turn = 'w';
    this.over = false; this.winner = null; this.reason = null;
    this.nextEvent = 10; this.nextHeavy = 35; this.nextEpic = 45; this.later = []; this.streak = { w: 0, b: 0 };
    this.nextMove = 1;
    this.nextPassCheck = 0;
    this.deadline = TURN_TIME;
    this.timeouts = { w: 0, b: 0 };
    this.moveCount = 0;
    this.hands = { w: [], b: [] };
    this.souls = { w: 0, b: 0 };
    this.upg = { w: new Set(), b: new Set() };
    this.totem = { w: false, b: false };
    this.spellsUsed = { w: 0, b: 0 };
    this.mineOwners = new Map();
    this.nextCardId = 1;
    for (let c = 0; c < 8; c++) {
      this.add('b', BACK[c], 0, c); this.add('b', 'P', 1, c);
      this.add('w', 'P', 6, c); this.add('w', BACK[c], 7, c);
    }
  }

  add(color, kind, r, c) {
    const p = { id: this.nextId++, color, kind, r, c };
    this.pieces.set(p.id, p); this.board[r * 8 + c] = p; return p;
  }
  at(r, c) { return this.board[r * 8 + c]; }
  ev(...a) { this.events.push(a.map((x) => (typeof x === 'number' ? r2(x) : x))); }
  blocked(r, c) { return this.obst.has(r * 8 + c); }

  hasUpg(col, node) { return this.upg[col].has(node); }
  maxHand(col) { return this.hasUpg(col, 'magic_1') ? 5 : 3; }
  maxSpellsPerTurn(col) { return this.hasUpg(col, 'magic_3') ? 2 : 1; }
  pawnCardChance(col) { return this.hasUpg(col, 'magic_2') ? 0.8 : 0.5; }
  cardsView(col) { return (this.hands[col] || []).map((c) => ({ id: c.id, type: c.type, target: c.target })); }

  addSouls(col, victim) {
    const gain = (VAL[victim.kind] || 1) + (this.hasUpg(col, 'blood_1') ? 1 : 0);
    this.souls[col] += gain;
    this.ev('soul', victim.c + 0.5, victim.r + 0.5, col, gain);
  }

  grantCard(col) {
    if (this.over) return false;
    if (this.hands[col].length >= this.maxHand(col)) { this.ev('cardfull', col); return false; }
    const sp = pickSpell();
    this.hands[col].push({ id: this.nextCardId++, type: sp.type, target: sp.target });
    this.ev('card', col);
    return true;
  }

  // ---- правила (без шахов: игра идёт до взятия короля)
  moves(p) {
    const out = [];
    if (p.frozenUntil && p.frozenUntil > this.t) return out;
    const { r, c } = p;
    const hit = (t) => t.color !== p.color && !(t.shieldUntil > this.t);
    const ok = (rr, cc) => inb(rr, cc) && !this.blocked(rr, cc) && (!this.at(rr, cc) || hit(this.at(rr, cc)));
    if (p.kind === 'P') {
      const d = p.color === 'w' ? -1 : 1, start = p.color === 'w' ? 6 : 1;
      if (inb(r + d, c) && !this.at(r + d, c) && !this.blocked(r + d, c)) {
        out.push([r + d, c]);
        if (r === start && !this.at(r + 2 * d, c) && !this.blocked(r + 2 * d, c)) out.push([r + 2 * d, c]);
      }
      for (const dc of [-1, 1]) {
        const t = inb(r + d, c + dc) && this.at(r + d, c + dc);
        if (t && hit(t)) out.push([r + d, c + dc]);
      }
    } else if (p.kind === 'N') {
      for (const [dr, dc] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) if (ok(r + dr, c + dc)) out.push([r + dr, c + dc]);
    } else if (p.kind === 'K') {
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && ok(r + dr, c + dc)) out.push([r + dr, c + dc]);
    } else {
      const dirs = [];
      if ('RQ'.includes(p.kind)) dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
      if ('BQ'.includes(p.kind)) dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (inb(rr, cc) && !this.blocked(rr, cc)) {
          const t = this.at(rr, cc);
          if (t) { if (hit(t)) out.push([rr, cc]); break; }
          out.push([rr, cc]); rr += dr; cc += dc;
        }
      }
    }
    return out;
  }

  hasMoves(color) {
    for (const p of this.pieces.values()) if (p.color === color && this.moves(p).length) return true;
    return false;
  }

  finish(winner, reason) {
    if (this.over) return;
    this.over = true; this.winner = winner; this.reason = reason;
  }

  kill(p, killerColor = null) {
    if (!this.pieces.has(p.id)) return false;
    if (p.shieldUntil > this.t) { this.ev('shieldhit', p.c + 0.5, p.r + 0.5); return false; }
    if (p.kind === 'K' && this.totem[p.color]) {
      this.totem[p.color] = false;
      p.shieldUntil = this.t + 6;
      this.ev('totem', p.c + 0.5, p.r + 0.5, p.color);
      return false;
    }
    this.pieces.delete(p.id);
    if (this.board[p.r * 8 + p.c] === p) this.board[p.r * 8 + p.c] = null;
    this.ev('kill', p.c + 0.5, p.r + 0.5, p.color, p.kind);
    if (killerColor && killerColor !== p.color && p.kind !== 'K') this.addSouls(killerColor, p);
    if (p.kind === 'K') this.finish(other(p.color), 'king');
    return true;
  }

  apply(p, r, c) {
    const fr = p.r, fc = p.c;
    const victim = this.at(r, c);
    this.board[fr * 8 + fc] = null;
    if (victim && !this.kill(victim, p.color)) {
      this.board[fr * 8 + fc] = p;         // цель спас щит или тотем — возвращаем фигуру
      return false;
    }
    p.r = r; p.c = c; this.board[r * 8 + c] = p;
    this.ev('move', fr + 0.5, fc + 0.5, r + 0.5, c + 0.5, victim ? 1 : 0);
    if (p.kind === 'P' && (r === 0 || r === 7)) { p.kind = 'Q'; this.ev('upgrade', c + 0.5, r + 0.5, p.color); }
    const k = r * 8 + c;
    if (this.mines.has(k)) {
      const mOwner = this.mineOwners.get(k) || null;
      this.mines.delete(k); this.mineOwners.delete(k);
      this.ev('boom', c + 0.5, r + 0.5);
      if (p.kind !== 'K') this.kill(p, mOwner);
    }
    if (this.stars.has(k)) { this.stars.delete(k); this.bonus = true; this.ev('star', c + 0.5, r + 0.5, p.color); }
    if (this.items.has(k)) {                // молоток бьёт соседа
      this.items.delete(k);
      const vs = [...this.pieces.values()].filter((q) => q.color !== p.color && q.kind !== 'K' && Math.max(Math.abs(q.r - r), Math.abs(q.c - c)) === 1);
      if (vs.length) this.kill(pick(vs), p.color);
    }
    if (victim && !this.over && this.hasUpg(p.color, 'blood_3') && Math.random() < 0.5) {
      this.grantCard(p.color);
    }
    return true;
  }

  // фигуры цвета col, бьющие клетку (r,c)
  attackers(col, r, c) {
    const out = [], saved = this.board[r * 8 + c];
    this.board[r * 8 + c] = { id: -1, color: other(col), kind: 'P', r, c };
    for (const q of this.pieces.values()) if (q.color === col && this.moves(q).some(([mr, mc]) => mr === r && mc === c)) out.push(q);
    this.board[r * 8 + c] = saved;
    return out;
  }

  // грубая оценка хода: выигрыш материала минус риск потери
  scoreMove(p, r, c) {
    const me = p.color, fr = p.r, fc = p.c, v = this.board[r * 8 + c];
    const gain = v ? (v.kind === 'K' ? 100 : VAL[v.kind]) : 0;
    const promo = p.kind === 'P' && (r === 0 || r === 7) ? 8 : 0;
    if (gain >= 100) return 100;
    this.board[fr * 8 + fc] = null; this.board[r * 8 + c] = p; p.r = r; p.c = c;
    if (v) this.pieces.delete(v.id);
    let threat = 0;
    for (const q of [...this.pieces.values()]) {
      if (q.color === me) continue;
      for (const [mr, mc] of this.moves(q)) {
        const t = this.at(mr, mc);
        if (!t || t.color !== me) continue;
        const tv = t.kind === 'K' ? 100 : VAL[t.kind];
        const back = t.kind !== 'K' && this.attackers(me, mr, mc).some((x) => x !== t);   // короля прикрыть нельзя: взяли - конец
        threat = Math.max(threat, tv - (back ? VAL[q.kind] : 0));
      }
    }
    if (v) this.pieces.set(v.id, v);
    this.board[r * 8 + c] = v || null; this.board[fr * 8 + fc] = p; p.r = fr; p.c = fc;
    return gain + promo - Math.max(0, threat);
  }

  // ход + оценка каждого хода
  applyRated(p, r, c) {
    let best = -99, mine = 0;
    const me = p.color;
    for (const q of [...this.pieces.values()]) if (q.color === me) for (const [mr, mc] of this.moves(q)) {
      const sc = this.scoreMove(q, mr, mc); if (sc > best) best = sc;
      if (q === p && mr === r && mc === c) mine = sc;
    }
    const victim = this.at(r, c), kind0 = p.kind, fr = p.r, fc = p.c;
    const trade = victim && victim.kind !== 'K' ? VAL[victim.kind] - VAL[p.kind] : -99;
    const moved = this.apply(p, r, c);
    if (this.over) return;
    if (kind0 === 'P' && moved && Math.random() < this.pawnCardChance(me)) this.grantCard(me);
    if (!moved) return;
    const loss = Math.max(0, best - mine);
    let code;
    if (trade >= 4 && loss <= 1) code = 'brilliant';
    else if (trade >= 2 && loss <= 1) code = 'great';
    else if (loss <= 0) code = best > 0 ? 'best' : 'good';
    else if (loss < 2) code = 'inaccuracy';
    else if (loss < 3) code = 'mistake';
    else code = 'blunder';
    this.ev('rate', c + 0.5, r + 0.5, me, code, fr, fc, r, c, kind0, victim ? 1 : 0);
    // серия хороших ходов награждается щитом королю
    if (code === 'brilliant' || code === 'great' || code === 'best') this.streak[me]++;
    else if (code !== 'good') this.streak[me] = 0;
    if (this.streak[me] >= 3) {
      this.streak[me] = 0;
      const k = [...this.pieces.values()].find((q) => q.kind === 'K' && q.color === me);
      if (k) { k.shieldUntil = this.t + 9; this.ev('streak', k.c + 0.5, k.r + 0.5, me); }
    }
  }

  // ход игрока; возвращает true, если принят
  tryMove(color, f, to) {
    if (this.over || this.turn !== color) return false;
    if (!Array.isArray(f) || !Array.isArray(to)) return false;
    const [fr, fc] = f.map(Number), [tr, tc] = to.map(Number);
    if (![fr, fc, tr, tc].every(Number.isInteger) || !inb(fr, fc) || !inb(tr, tc)) return false;
    const p = this.at(fr, fc);
    if (!p || p.color !== color) return false;
    if (!this.moves(p).some(([r, c]) => r === tr && c === tc)) return false;
    this.applyRated(p, tr, tc);
    this.afterMove(color);
    return true;
  }

  afterMove(color) {
    this.moveCount++;
    this.timeouts[color] = 0;
    if (this.bonus && !this.over) {            // звезда или карта времени: ходи ещё раз
      this.bonus = false; this.turn = color; this.deadline = this.t + TURN_TIME;
      this.spellsUsed[color] = 0;
      this.ev('bonus', color);
      if (this.mode === 'bot' && color === 'b') this.nextMove = this.t + 0.9 + Math.random() * 0.5;
      return;
    }
    this.bonus = false;
    this.turn = other(color);
    this.spellsUsed[this.turn] = 0;
    this.deadline = this.t + TURN_TIME;
    if (this.mode === 'bot' && this.turn === 'b') this.nextMove = this.t + (this.level >= 4 ? 0.4 : this.level >= 3 ? 0.5 : 0.9) + Math.random() * 0.7;
  }

  // оценка позиции для бота: сумма «ценности» фигур + мелкие позиционные бонусы
  botScore(p, r, c, deep) {
    const me = p.color, v = this.at(r, c), k = r * 8 + c;
    let sc = this.scoreMove(p, r, c);
    if (this.mines.has(k) && p.kind !== 'K') sc -= VAL[p.kind] + 3;
    if (this.stars.has(k)) sc += 1.4;
    if (this.items.has(k)) sc += 0.7;
    if (p.kind === 'P') sc += 0.06 * (me === 'w' ? 6 - r : r - 1);
    if ((p.kind === 'N' || p.kind === 'B') && (p.r === (me === 'w' ? 7 : 0))) sc += 0.35;
    sc += 0.04 * (3.5 - Math.abs(3.5 - r) + 3.5 - Math.abs(3.5 - c));
    if (p.kind === 'K' && !v) sc -= 0.25;
    {                                             // угроза королю соперника: следующим ходом можем взять
      const ek = [...this.pieces.values()].find((q) => q.kind === 'K' && q.color !== me);
      if (ek && ek !== v) {
        const fr = p.r, fc = p.c;
        this.board[fr * 8 + fc] = null; this.board[r * 8 + c] = p; p.r = r; p.c = c;
        if (this.moves(p).some(([mr, mc]) => mr === ek.r && mc === ek.c)) sc += 2.2;
        this.board[r * 8 + c] = v || null; this.board[fr * 8 + fc] = p; p.r = fr; p.c = fc;
      }
    }
    if (deep) {                                   // ответ соперника: ход, после которого он выигрывает больше всего
      const fr = p.r, fc = p.c;
      this.board[fr * 8 + fc] = null; this.board[r * 8 + c] = p; p.r = r; p.c = c;
      if (v) this.pieces.delete(v.id);
      let worst = 0;
      for (const q of [...this.pieces.values()]) {
        if (q.color === me) continue;
        for (const [mr, mc] of this.moves(q)) {
          const t = this.at(mr, mc); if (!t) continue;
          const tv = t.kind === 'K' ? 100 : VAL[t.kind];
          const back = t.kind !== 'K' && this.attackers(me, mr, mc).some((x) => x !== t);
          worst = Math.max(worst, tv - (back ? VAL[q.kind] : 0));
        }
      }
      if (v) this.pieces.set(v.id, v);
      this.board[r * 8 + c] = v || null; this.board[fr * 8 + fc] = p; p.r = fr; p.c = fc;
      sc -= worst * 0.35;
    }
    return sc;
  }

  // поиск для «монстра»: альфа-бета по материалу
  evalMat(me) { let s = 0; for (const q of this.pieces.values()) { const v = q.kind === 'K' ? 1000 : VAL[q.kind] + (q.kind === 'P' ? 0.04 * (q.color === 'w' ? 6 - q.r : q.r - 1) : 0.03 * (3.5 - Math.abs(3.5 - q.r) + 3.5 - Math.abs(3.5 - q.c))); s += q.color === me ? v : -v; } return s; }
  mk(p, r, c) {
    const fr = p.r, fc = p.c, v = this.at(r, c), kind = p.kind;
    this.board[fr * 8 + fc] = null; if (v) this.pieces.delete(v.id);
    p.r = r; p.c = c; this.board[r * 8 + c] = p; if (kind === 'P' && (r === 0 || r === 7)) p.kind = 'Q';
    return { p, fr, fc, v, kind };
  }
  unmk(u) { const { p, fr, fc, v, kind } = u; this.board[p.r * 8 + p.c] = v || null; p.kind = kind; p.r = fr; p.c = fc; this.board[fr * 8 + fc] = p; if (v) this.pieces.set(v.id, v); }
  search(depth, col, me, a, b) {
    if (depth === 0 || ++this._nodes > this._budget) return this.evalMat(me);
    const list = [];
    for (const p of [...this.pieces.values()]) if (p.color === col) for (const [r, c] of this.moves(p)) { const t = this.at(r, c); list.push([p, r, c, t ? (t.kind === 'K' ? 1000 : VAL[t.kind]) : 0]); }
    if (!list.length) return this.evalMat(me);
    list.sort((x, y) => y[3] - x[3]);
    const maxi = col === me; let best = maxi ? -1e9 : 1e9;
    for (const [p, r, c, tv] of list) {
      let v;
      if (tv >= 1000) v = maxi ? 5000 + depth : -5000 - depth;
      else { const u = this.mk(p, r, c); v = this.search(depth - 1, other(col), me, a, b); this.unmk(u); }
      if (maxi) { if (v > best) best = v; if (best > a) a = best; } else { if (v < best) best = v; if (best < b) b = best; }
      if (a >= b) break;
    }
    return best;
  }

  botMove() {
    this.botBuyUpgrade(this.turn);
    this.botTrySpell(this.turn);
    if (this.over) return;
    const me = this.turn, mine = [];
    for (const p of this.pieces.values()) if (p.color === me) for (const [r, c] of this.moves(p)) mine.push({ p, r, c });
    if (!mine.length) { this.bonus = false; this.turn = other(this.turn); this.spellsUsed[this.turn] = 0; this.deadline = this.t + TURN_TIME; return; }
    const lv = this.level;
    let m = null;
    const kcap = mine.filter((x) => { const t = this.at(x.r, x.c); return t && t.kind === 'K'; });
    if (kcap.length) m = pick(kcap);
    else if (lv <= 1) {
      const caps = mine.filter((x) => this.at(x.r, x.c));
      m = caps.length && Math.random() < 0.5 ? pick(caps) : pick(mine);
    } else {
      const noise = lv === 2 ? 1.1 : lv >= 4 ? 0.02 : 0.12;
      let list = mine.map((x) => ({ x, sc: this.botScore(x.p, x.r, x.c, false) + Math.random() * noise }));
      if (lv >= 3) {                              // второй слой: пересчитать лучшие кандидаты с учётом ответа соперника
        list.sort((a, b) => b.sc - a.sc);
        list = list.slice(0, 8).map((e) => ({ x: e.x, sc: this.botScore(e.x.p, e.x.r, e.x.c, true) + Math.random() * noise }));
      }
      list.sort((a, b) => b.sc - a.sc); m = list[0].x;
      if (lv >= 4) {                              // «монстр»: глубина 4 полуходов по лучшим кандидатам
        let top = -1e9;
        for (const e of list.slice(0, 12)) {
          const u = this.mk(e.x.p, e.x.r, e.x.c); this._nodes = 0; this._budget = 6000;
          const v = this.search(3, other(me), me, -1e9, 1e9); this.unmk(u);
          const f = v + e.sc * 0.2; if (f > top) { top = f; m = e.x; }
        }
      }
    }
    this.applyRated(m.p, m.r, m.c);
    this.afterMove(me);
  }

  autoMove() {                              // таймаут хода: случайный допустимый ход
    const mine = [];
    for (const p of this.pieces.values()) if (p.color === this.turn) for (const [r, c] of this.moves(p)) mine.push({ p, r, c });
    if (!mine.length) { this.bonus = false; this.turn = other(this.turn); this.spellsUsed[this.turn] = 0; this.deadline = this.t + TURN_TIME; return; }
    const m = pick(mine), color = this.turn, n = this.timeouts[color] + 1;
    this.applyRated(m.p, m.r, m.c);
    this.afterMove(color);
    this.timeouts[color] = n;                 // afterMove обнуляет счётчик - вернём
  }

  resign(color) { this.finish(other(color), 'resign'); }

  // ---- карты заклинаний и дерево прокачки
  castSpell(color, cardId, to) {
    if (this.over || this.turn !== color) return false;
    if (this.spellsUsed[color] >= this.maxSpellsPerTurn(color)) return false;
    const idx = this.hands[color].findIndex((x) => x.id === Number(cardId));
    if (idx < 0) return false;
    const card = this.hands[color][idx];
    let tr = -1, tc = -1;
    if (card.target !== 'instant') {
      if (!Array.isArray(to)) return false;
      [tr, tc] = to.map(Number);
      if (!Number.isInteger(tr) || !Number.isInteger(tc) || !inb(tr, tc)) return false;
    }
    const k = tr >= 0 ? tr * 8 + tc : -1;
    const tgt = tr >= 0 ? this.at(tr, tc) : null;

    if (card.type === 'meteor') {
      if (!tgt || tgt.color === color || tgt.kind === 'K') return false;
      const rad = this.hasUpg(color, 'blood_2') ? 1 : 0;
      this.strikes.push({ type: 'meteor', r: tr, c: tc, left: 1.1, total: 1.1, rad, owner: color });
      this.ev('warn', tc + 0.5, tr + 0.5, 'meteor');
    } else if (card.type === 'bolt') {
      if (!tgt || tgt.color === color || tgt.kind === 'K') return false;
      this.strikes.push({ type: 'bolt', r: tr, c: tc, left: 0.55, total: 0.55, rad: 0, owner: color });
      this.ev('warn', tc + 0.5, tr + 0.5, 'bolt');
    } else if (card.type === 'freeze') {
      if (!tgt || tgt.color === color || tgt.kind === 'K') return false;
      tgt.frozenUntil = Math.max(tgt.frozenUntil || 0, this.t + (this.hasUpg(color, 'guard_2') ? 15 : 10));
      this.ev('freeze', tc + 0.5, tr + 0.5);
    } else if (card.type === 'shield') {
      if (!tgt || tgt.color !== color) return false;
      tgt.shieldUntil = Math.max(tgt.shieldUntil || 0, this.t + (this.hasUpg(color, 'guard_1') ? 18 : 10));
      this.ev('shield', tc + 0.5, tr + 0.5);
    } else if (card.type === 'mine') {
      if (tgt || this.blocked(tr, tc) || this.mines.has(k) || this.stars.has(k) || this.items.has(k)) return false;
      this.mines.add(k); this.mineOwners.set(k, color);
      this.ev('minespawn', tc + 0.5, tr + 0.5);
    } else if (card.type === 'evolve') {
      const nextMap = { P: ['N', 'B', 'R'], N: ['R', 'Q'], B: ['R', 'Q'], R: ['Q'] };
      if (!tgt || tgt.color !== color || !nextMap[tgt.kind]) return false;
      tgt.kind = pick(nextMap[tgt.kind]);
      this.ev('evolve', tc + 0.5, tr + 0.5, color, tgt.kind);
    } else if (card.type === 'paradrop') {
      if (tgt || this.blocked(tr, tc) || this.mines.has(k) || this.stars.has(k) || this.items.has(k)) return false;
      if (color === 'w' ? tr < 4 : tr > 3) return false;
      const kind = this.hasUpg(color, 'guard_2') && Math.random() < 0.4 ? 'N' : 'P';
      this.add(color, kind, tr, tc);
      this.ev('paradrop', tc + 0.5, tr + 0.5, color, kind);
    } else if (card.type === 'defect') {
      if (!tgt || tgt.color === color || tgt.kind === 'K' || tgt.kind === 'Q') return false;
      tgt.color = color;
      this.ev('defect', tc + 0.5, tr + 0.5, color);
    } else if (card.type === 'portal') {
      const pool = [...this.pieces.values()].filter((q) => q.kind !== 'K');
      if (pool.length < 2) return false;
      const a = pick(pool); let b = pick(pool); while (b === a) b = pick(pool);
      const ar = a.r, ac = a.c;
      this.board[a.r * 8 + a.c] = b; this.board[b.r * 8 + b.c] = a;
      a.r = b.r; a.c = b.c; b.r = ar; b.c = ac;
      this.ev('portal', a.c + 0.5, a.r + 0.5, b.c + 0.5, b.r + 0.5);
    } else if (card.type === 'timewarp') {
      if (this.bonus) return false;
      this.bonus = true;
      this.deadline = Math.max(this.deadline, this.t + 5);
      this.ev('bonusready', color);
    } else {
      return false;
    }

    this.hands[color].splice(idx, 1);
    this.spellsUsed[color]++;
    return true;
  }

  buyUpgrade(color, nodeId) {
    if (this.over) return false;
    const node = TREE_NODES[nodeId];
    if (!node || this.upg[color].has(nodeId)) return false;
    if (node.req && !this.upg[color].has(node.req)) return false;
    if (this.souls[color] < node.cost) return false;
    this.souls[color] -= node.cost;
    this.upg[color].add(nodeId);
    if (nodeId === 'guard_1') {
      const king = [...this.pieces.values()].find((q) => q.kind === 'K' && q.color === color);
      if (king) { king.shieldUntil = Math.max(king.shieldUntil || 0, this.t + 8); this.ev('shield', king.c + 0.5, king.r + 0.5); }
    } else if (nodeId === 'magic_3') {
      this.grantCard(color);
    } else if (nodeId === 'guard_3') {
      this.totem[color] = true;
      const free = this.emptySquares();
      const rows = color === 'w' ? [5, 6, 7] : [0, 1, 2];
      const own = free.filter(([r]) => rows.includes(r));
      const pool = own.length ? own : free;
      if (pool.length) {
        const [r, c] = pick(pool);
        this.add(color, 'N', r, c);
        this.ev('paradrop', c + 0.5, r + 0.5, color, 'N');
      }
    }
    this.ev('upg', color, nodeId);
    return true;
  }

  botBuyUpgrade(col) {
    for (const [id, n] of Object.entries(TREE_NODES)) {
      if (!this.upg[col].has(id) && (!n.req || this.upg[col].has(n.req)) && this.souls[col] >= n.cost) {
        if (Math.random() < 0.7) { this.buyUpgrade(col, id); return; }
      }
    }
  }

  botTrySpell(col) {
    if (this.spellsUsed[col] >= this.maxSpellsPerTurn(col) || !this.hands[col].length || Math.random() > 0.45) return;
    const card = this.hands[col][0];
    let to = null;
    const enemies = [...this.pieces.values()].filter((q) => q.color !== col && q.kind !== 'K')
      .sort((a, b) => (VAL[b.kind] || 0) - (VAL[a.kind] || 0));
    const allies = [...this.pieces.values()].filter((q) => q.color === col);
    if (['meteor', 'bolt', 'freeze'].includes(card.type)) {
      const list = card.type === 'freeze' ? enemies.filter((q) => !(q.frozenUntil > this.t)) : enemies;
      if (list.length) to = [list[0].r, list[0].c];
    } else if (card.type === 'defect') {
      const list = enemies.filter((q) => q.kind !== 'Q');
      if (list.length) to = [list[0].r, list[0].c];
    } else if (card.type === 'shield') {
      const king = allies.find((q) => q.kind === 'K' && !(q.shieldUntil > this.t));
      const tgt = king || allies.find((q) => !(q.shieldUntil > this.t));
      if (tgt) to = [tgt.r, tgt.c];
    } else if (card.type === 'evolve') {
      const list = allies.filter((q) => q.kind !== 'K' && q.kind !== 'Q');
      if (list.length) { const tgt = pick(list); to = [tgt.r, tgt.c]; }
    } else if (card.type === 'mine' || card.type === 'paradrop') {
      let free = this.emptySquares();
      if (card.type === 'paradrop') free = free.filter(([r]) => (col === 'w' ? r >= 4 : r <= 3));
      if (free.length) to = pick(free);
    }
    this.castSpell(col, card.id, to);
  }

  // ---- хаос
  emptySquares() {
    const out = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (!this.at(r, c) && !this.obst.has(r * 8 + c) && !this.items.has(r * 8 + c) && !this.stars.has(r * 8 + c) && !this.mines.has(r * 8 + c)) out.push([r, c]);
    return out;
  }

  spawnEvent() {
    // лёгкие события - часто, разрушительные - редко и только пока на доске хватает фигур
    const HEAVY = ['kingshot', 'bomb', 'air', 'bolt', 'meteor'];
    const crowd = [...this.pieces.values()].filter((q) => q.kind !== 'K').length;
    let kind = pick(['car', 'corgi', 'catapult', 'wall', 'wall', 'hammer', 'portal', 'upgrade', 'upgrade', 'ufo', 'ufo', 'freeze', 'freeze', 'defect', 'defect', 'tornado', 'star', 'star', 'party', 'shield', 'shield', 'paradrop', 'paradrop', 'evolve', 'evolve', 'mine', 'mine', 'timewarp']);
    if (this.t >= this.nextEpic && crowd >= 14 && Math.random() < 0.6) {
      kind = 'normandy'; this.nextEpic = this.t + 100 + Math.random() * 60; this.nextHeavy = Math.max(this.nextHeavy, this.t + 20);
    } else if (this.t >= this.nextHeavy && crowd >= 12 && Math.random() < 0.6) {
      kind = pick(HEAVY); this.nextHeavy = this.t + 28 + Math.random() * 14;
    }
    const free = this.emptySquares();
    const count = (type) => [...this.obst.values()].filter((o) => o.type === type).length;
    if (kind === 'car' && this.cars.length < 1) {
      const d = pick([-1, 1]);
      this.cars.push({ x: d > 0 ? -0.9 : 8.9, row: Math.floor(Math.random() * 8), d });
      this.ev('car');
    } else if (kind === 'corgi' && this.corgis.length < 2) {
      const d = pick([-1, 1]);
      this.corgis.push({ x: d > 0 ? -0.5 : 8.5, row: Math.floor(Math.random() * 8), d, ph: Math.random() * 6 });
    } else if (free.length && kind === 'catapult' && count('cat') < 2) {
      const [r, c] = pick(free); this.obst.set(r * 8 + c, { type: 'cat', until: this.t + 7, next: this.t + 1 });
    } else if (free.length && kind === 'wall' && count('wall') < 3) {
      const [r, c] = pick(free); this.obst.set(r * 8 + c, { type: 'wall', until: this.t + 9 });
    } else if (free.length && kind === 'hammer' && this.items.size < 3) {
      const [r, c] = pick(free); this.items.add(r * 8 + c);
    } else if (kind === 'kingshot' && this.guns.length < 2) {
      const kings = [...this.pieces.values()].filter((p) => p.kind === 'K');
      if (kings.length) {
        const targets = [...this.pieces.values()].filter((q) => q.kind !== 'K');
        if (targets.length) {
          const s = pick(kings), t = pick(targets);
          this.guns.push({ s, t, age: 0, fired: false, self: false, tx: t.c + 0.5, ty: t.r + 0.5 });
        }
      }
    } else if (free.length && kind === 'bomb' && this.bombs.length < 3) {
      const [r, c] = pick(free); this.bombs.push({ r, c, left: 2.5 });
    } else if (kind === 'portal' && this.pieces.size >= 2) {
      const all = [...this.pieces.values()];
      const a = pick(all); let b = pick(all); while (b === a) b = pick(all);
      const ar = a.r, ac = a.c;
      this.board[a.r * 8 + a.c] = b; this.board[b.r * 8 + b.c] = a;
      a.r = b.r; a.c = b.c; b.r = ar; b.c = ac;
      this.ev('portal', a.c + 0.5, a.r + 0.5, b.c + 0.5, b.r + 0.5);
    } else if (kind === 'air' && this.planes.length < 1) {
      const d = pick([-1, 1]);
      this.planes.push({ x: d > 0 ? -1.5 : 9.5, row: Math.floor(Math.random() * 8), d, last: null });
      this.ev('plane', 0, 0);
    } else if (kind === 'meteor' && this.strikes.filter((k) => k.type === 'meteor').length < 1) {
      const r = Math.floor(Math.random() * 8), c = Math.floor(Math.random() * 8);
      this.strikes.push({ type: 'meteor', r, c, left: 1.9, total: 1.9, rad: 0 });
      this.ev('warn', c + 0.5, r + 0.5, 'meteor');
    } else if (kind === 'bolt' && this.strikes.filter((k) => k.type === 'bolt').length < 2) {
      const ts = [...this.pieces.values()].filter((q) => q.kind !== 'K');
      if (ts.length) { const t = pick(ts); this.strikes.push({ type: 'bolt', r: t.r, c: t.c, left: 0.75, total: 0.75, rad: 0 }); this.ev('warn', t.c + 0.5, t.r + 0.5, 'bolt'); }
    } else if (kind === 'ufo' && free.length) {
      const ts = [...this.pieces.values()].filter((q) => q.kind !== 'K');
      if (ts.length) {
        const t = pick(ts), [r, c] = pick(free), fr = t.r, fc = t.c;
        this.board[fr * 8 + fc] = null; t.r = r; t.c = c; this.board[r * 8 + c] = t;
        this.ev('ufo', fc + 0.5, fr + 0.5, c + 0.5, r + 0.5);
      }
    } else if (kind === 'freeze') {
      const ts = [...this.pieces.values()].filter((q) => q.kind !== 'K' && !(q.frozenUntil > this.t));
      if (ts.length && [...this.pieces.values()].filter((q) => q.frozenUntil > this.t).length < 2) {
        const q = pick(ts); q.frozenUntil = this.t + 9; this.ev('freeze', q.c + 0.5, q.r + 0.5);
      }
    } else if (kind === 'defect') {
      const ts = [...this.pieces.values()].filter((q) => q.kind !== 'K' && q.kind !== 'P');
      if (ts.length) { const q = pick(ts); q.color = other(q.color); this.ev('defect', q.c + 0.5, q.r + 0.5, q.color); }
    } else if (kind === 'tornado') {
      const cr = 1 + Math.floor(Math.random() * 6), cc = 1 + Math.floor(Math.random() * 6);
      const near = [...this.pieces.values()].filter((q) => q.kind !== 'K' && Math.max(Math.abs(q.r - cr), Math.abs(q.c - cc)) <= 1);
      this.ev('tornado', cc + 0.5, cr + 0.5);
      for (const q of near) {
        const spots = this.emptySquares().filter(([r, c]) => Math.max(Math.abs(r - cr), Math.abs(c - cc)) <= 3);
        if (!spots.length) break;
        const [r, c] = pick(spots); this.board[q.r * 8 + q.c] = null; q.r = r; q.c = c; this.board[r * 8 + c] = q;
      }
    } else if (kind === 'star' && free.length && this.stars.size < 1) {
      const [r, c] = pick(free); this.stars.add(r * 8 + c); this.ev('starspawn', c + 0.5, r + 0.5);
    } else if (kind === 'party') {
      this.ev('party');
    } else if (kind === 'normandy') {            // обстрел с моря, затем десант для обеих сторон
      this.ev('normandy');
      for (let i = 0; i < 4; i++) {
        const q = [...this.pieces.values()].filter((x) => x.kind !== 'K');
        const t = q.length ? pick(q) : null;
        const r = t && Math.random() < 0.5 ? t.r : Math.floor(Math.random() * 8), c = t && r === t.r ? t.c : Math.floor(Math.random() * 8);
        const d = 1.1 + i * 0.5;
        this.strikes.push({ type: 'air', r, c, left: d, total: d, rad: 0 });
        this.ev('shellwarn', c + 0.5, r + 0.5, i);
      }
      this.later.push({ at: this.t + 3.6, fn: () => this.landing() });
    } else if (kind === 'shield') {
      const ts = [...this.pieces.values()].filter((q) => !(q.shieldUntil > this.t));
      if (ts.length) { const q = pick(ts); q.shieldUntil = this.t + 10; this.ev('shield', q.c + 0.5, q.r + 0.5); }
    } else if (kind === 'paradrop') {            // десант достаётся тому, у кого меньше фигур
      const cnt = { w: 0, b: 0 };
      for (const q of this.pieces.values()) cnt[q.color]++;
      const poor = cnt.w < cnt.b ? 'w' : 'b', diff = Math.abs(cnt.w - cnt.b);
      if (diff >= 3) {
        const rows = poor === 'w' ? [4, 5, 6] : [1, 2, 3];
        let spots = free.filter(([r]) => rows.includes(r));
        for (let i = 0; i < Math.min(2, Math.ceil(diff / 3)) && spots.length; i++) {
          const j = Math.floor(Math.random() * spots.length), [r, c] = spots.splice(j, 1)[0];
          const q = this.add(poor, pick(['P', 'P', 'N', 'B']), r, c); this.ev('paradrop', c + 0.5, r + 0.5, poor, q.kind);
        }
      }
    } else if (kind === 'evolve') {
      const ts = [...this.pieces.values()].filter((q) => q.kind !== 'K');
      if (ts.length) {
        const q = pick(ts); const to = pick(['N', 'B', 'R', 'Q'].filter((x) => x !== q.kind));
        q.kind = to; this.ev('evolve', q.c + 0.5, q.r + 0.5, q.color, to);
      }
    } else if (kind === 'mine' && free.length && this.mines.size < 3) {
      const [r, c] = pick(free); this.mines.add(r * 8 + c); this.ev('minespawn', c + 0.5, r + 0.5);
    } else if (kind === 'timewarp') {
      this.bonus = false; this.turn = other(this.turn); this.spellsUsed[this.turn] = 0; this.deadline = this.t + TURN_TIME;
      if (this.mode === 'bot' && this.turn === 'b') this.nextMove = this.t + 1.2;
      this.ev('timewarp', this.turn);
    } else if (kind === 'upgrade') {
      const pawns = [...this.pieces.values()].filter((p) => p.kind === 'P');
      if (pawns.length) { const p = pick(pawns); p.kind = 'Q'; this.ev('upgrade', p.c + 0.5, p.r + 0.5, p.color); }
    }
  }

  landing() {
    const cnt = { w: 0, b: 0 };
    for (const q of this.pieces.values()) cnt[q.color]++;
    for (const col of ['w', 'b']) {
      const n = 2 + (cnt[col] + 3 <= cnt[other(col)] ? 1 : 0) + (cnt[col] + 6 <= cnt[other(col)] ? 1 : 0);
      const rows = col === 'w' ? [4, 5, 6] : [1, 2, 3];
      let spots = this.emptySquares().filter(([r]) => rows.includes(r));
      for (let i = 0; i < n && spots.length; i++) {
        const [r, c] = spots.splice(Math.floor(Math.random() * spots.length), 1)[0];
        this.add(col, 'P', r, c); this.ev('land', c + 0.5, r + 0.5, col);
      }
    }
  }

  update(dt) {
    if (this.over) return;
    this.t += dt;
    if (this.later.length) { for (const l of this.later.filter((x) => this.t >= x.at)) l.fn(); this.later = this.later.filter((x) => this.t < x.at); }
    if ([...this.pieces.values()].every((q) => q.kind === 'K')) { this.finish(null, 'stalemate'); return; }
    if (this.t > MAX_GAME) { this.finish(null, 'time'); return; }

    // ходы: бот / пропуск / таймер
    if (this.mode === 'bot' && this.turn === 'b') {
      if (this.t >= this.nextMove) this.botMove();
    } else if (this.t >= this.nextPassCheck) {
      this.nextPassCheck = this.t + 0.5;
      if (!this.hasMoves(this.turn)) { this.bonus = false; this.turn = other(this.turn); this.spellsUsed[this.turn] = 0; this.deadline = this.t + TURN_TIME; }
    }
    if ((this.mode === 'pvp' || this.turn === 'w') && this.t >= this.deadline && !this.over) {
      const who = this.turn;
      if (this.timeouts[who] >= MAX_AFK) { this.finish(other(who), 'timeout'); return; }
      this.ev('timeout', who);
      this.autoMove();
    }

    if (this.t >= this.nextEvent) { this.spawnEvent(); this.nextEvent = this.t + 7 + Math.random() * 6; }

    for (const [k, o] of [...this.obst]) {
      if (this.t >= o.until) this.obst.delete(k);
      else if (o.type === 'cat' && this.t >= o.next) {
        o.next = this.t + 1.6;
        const ts = [...this.pieces.values()].filter((p) => p.kind !== 'K');
        if (ts.length) { this.shots.push({ sx: (k % 8) + 0.5, sy: Math.floor(k / 8) + 0.5, target: pick(ts), t: 0 }); this.ev('catapult'); }
      }
    }
    for (const s of this.shots) { s.t += dt / 0.7; if (s.t >= 1 && this.pieces.has(s.target.id)) this.kill(s.target); }
    this.shots = this.shots.filter((s) => s.t < 1);

    for (const car of this.cars) {
      car.x += car.d * 7 * dt;
      for (const p of [...this.pieces.values()]) if (p.kind !== 'K' && Math.abs(p.r - car.row) < 0.45 && Math.abs(p.c + 0.5 - car.x) < 0.75) this.kill(p);
    }
    this.cars = this.cars.filter((c) => c.x > -1.9 && c.x < 9.9);

    for (const dog of this.corgis) {
      dog.x += dog.d * 3.75 * dt; dog.ph += dt * 18;
      for (const p of [...this.pieces.values()]) if (p.kind === 'P' && Math.abs(p.r - dog.row) < 0.4 && Math.abs(p.c + 0.5 - dog.x) < 0.425) this.kill(p);
    }
    this.corgis = this.corgis.filter((d) => d.x > -1.5 && d.x < 9.5);

    for (const g of this.guns) {
      g.age += dt;
      if (this.pieces.has(g.t.id)) { g.tx = g.t.c + 0.5; g.ty = g.t.r + 0.5; }
      if (!g.fired && g.age >= 0.7) {
        g.fired = true; this.ev('gun');
        if (this.pieces.has(g.t.id) && this.pieces.has(g.s.id)) this.kill(g.t);
      }
    }
    this.guns = this.guns.filter((g) => g.age < 1.0 && this.pieces.has(g.s.id));

    for (const b of this.bombs) {
      b.left -= dt;
      if (b.left <= 0) {
        this.ev('boom', b.c + 0.5, b.r + 0.5);
        for (const p of [...this.pieces.values()]) if (p.kind !== 'K' && Math.max(Math.abs(p.r - b.r), Math.abs(p.c - b.c)) <= 1) this.kill(p);
      }
    }
    this.bombs = this.bombs.filter((b) => b.left > 0);

    // воздушный удар: самолёт пролетает ряд и роняет бомбы
    for (const pl of this.planes) {
      pl.x += pl.d * 6 * dt;
      const cell = Math.floor(pl.x);
      if (cell >= 0 && cell < 8 && cell !== pl.last) {
        pl.last = cell;
        if (Math.random() < 0.22) this.strikes.push({ type: 'air', r: pl.row, c: cell, left: 0.8, total: 0.8, rad: 0 });
      }
    }
    this.planes = this.planes.filter((a) => a.x > -2.5 && a.x < 10.5);

    // падающие удары: бомба с самолёта, метеорит, молния
    for (const k of this.strikes) {
      k.left -= dt;
      if (k.left > 0) continue;
      const x = k.c + 0.5, y = k.r + 0.5;
      this.ev(k.type === 'air' ? 'hit' : k.type, x, y);
      const dead = [...this.pieces.values()].filter((q) =>
        q.kind !== 'K' &&
        (!k.owner || q.color !== k.owner) &&
        Math.max(Math.abs(q.r - k.r), Math.abs(q.c - k.c)) <= k.rad
      );
      if (k.type === 'bolt' && Math.random() < 0.45) {   // цепная молния на соседа
        const nb = [...this.pieces.values()].filter((q) =>
          q.kind !== 'K' &&
          (!k.owner || q.color !== k.owner) &&
          !dead.includes(q) &&
          Math.max(Math.abs(q.r - k.r), Math.abs(q.c - k.c)) === 1
        );
        if (nb.length) { const q = pick(nb); dead.push(q); this.ev('bolt', q.c + 0.5, q.r + 0.5); }
      }
      for (const q of dead) this.kill(q, k.owner || null);
    }
    this.strikes = this.strikes.filter((k) => k.left > 0);
  }

  snapshot() {
    const ev = this.events; this.events = [];
    return {
      t: 'snap', turn: this.turn, over: this.over, mc: this.moveCount,
      tl: (this.mode === 'pvp' || this.turn === 'w') ? Math.max(0, Math.round(this.deadline - this.t)) : null,
      p: [...this.pieces.values()].map((p) => [p.id, p.r, p.c, p.color, p.kind]),
      o: [...this.obst].map(([k, o]) => [Math.floor(k / 8), k % 8, o.type]),
      i: [...this.items].map((k) => [Math.floor(k / 8), k % 8]),
      c: this.cars.map((c) => [r2(c.x), c.row, c.d]),
      d: this.corgis.map((d) => [r2(d.x), d.row, d.d, r2(d.ph)]),
      s: this.shots.map((s) => [s.sx, s.sy, s.target.id, r2(s.t)]),
      g: this.guns.map((g) => [g.s.id, g.t.id, r2(g.age), r2(g.tx), r2(g.ty)]),
      b: this.bombs.map((b) => [b.r, b.c, r2(b.left)]),
      z: [...this.pieces.values()].filter((q) => q.frozenUntil > this.t).map((q) => [q.r, q.c, r2(q.frozenUntil - this.t)]),
      h: [...this.pieces.values()].filter((q) => q.shieldUntil > this.t).map((q) => [q.r, q.c, r2(q.shieldUntil - this.t)]),
      m: [...this.mines].map((k) => [Math.floor(k / 8), k % 8]),
      y: [...this.stars].map((k) => [Math.floor(k / 8), k % 8]),
      a: this.planes.map((a) => [r2(a.x), a.row, a.d]),
      k: this.strikes.map((k) => [k.type, k.r, k.c, r2(k.left), k.total]),
      souls: this.souls,
      upg: { w: [...this.upg.w], b: [...this.upg.b] },
      tot: this.totem,
      hc: { w: this.hands.w.length, b: this.hands.b.length },
      sp: this.spellsUsed,
      ms: { w: this.maxSpellsPerTurn('w'), b: this.maxSpellsPerTurn('b') },
      mh: { w: this.maxHand('w'), b: this.maxHand('b') },
      ev,
    };
  }
}

module.exports = { Match, TURN_TIME };

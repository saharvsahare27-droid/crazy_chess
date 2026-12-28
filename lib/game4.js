'use strict';
// ChessWow на четверых: крестовая доска 14x14, каждый сам за себя. Побеждает последний король.
const N = 14, TURN_TIME = 15, MAX_AFK = 3, MAX_GAME = 1200;
const VAL = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
const COLORS = ['r', 'b', 'y', 'g'];            // порядок хода: низ, лево, верх, право
const BACK = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const r2 = (x) => Math.round(x * 100) / 100;
const valid = (r, c) => r >= 0 && c >= 0 && r < N && c < N && !((r < 3 || r > 10) && (c < 3 || c > 10));
const rot = (k, r, c) => { for (let i = 0; i < k; i++) [r, c] = [c, N - 1 - r]; return [r, c]; };
const FWD = { r: [-1, 0], b: [0, 1], y: [1, 0], g: [0, -1] };

class Match4 {
  constructor(levels, mode) {
    // mode: falsy - каждый сам за себя (крест); 'cross' - 2x2 на кресте; 'field' - «Битва»: поле 16x10, стенка на стенку
    this.layout = mode === 'field' ? 'field' : 'cross';
    this.teams = !!mode;
    if (this.layout === 'field') {
      this.N = 16;
      this.valid = (r, c) => r >= 3 && r <= 12 && c >= 0 && c < 16;
      this.FWD = { r: [-1, 0], b: [-1, 0], y: [1, 0], g: [1, 0] };
      this.order = ['r', 'y', 'b', 'g'];         // команды ходят по очереди: низ, верх, низ, верх
      this.cen = [7.5, 7.5]; this.box = [3, 6]; this.cmax = 15;
    } else {
      this.N = 14; this.valid = valid; this.FWD = FWD; this.order = COLORS; this.cen = [6.5, 6.5]; this.box = [5, 5]; this.cmax = 13;
    }
    this.levels = levels || [0, 0, 0, 0];
    this.board = new Array(this.N * this.N).fill(null);
    this.pieces = new Map();
    this.nextId = 1; this.t = 0; this.turn = this.order[0]; this.over = false; this.winner = null; this.reason = null;
    this.alive = { r: true, b: true, y: true, g: true };
    this.place = [];                       // порядок вылета
    this.mines = new Set(); this.stars = new Set(); this.strikes = []; this.later = []; this.bonus = false;
    this.events = []; this.moveCount = 0; this.timeouts = { r: 0, b: 0, y: 0, g: 0 };
    this.streak = { r: 0, b: 0, y: 0, g: 0 };
    this.deadline = TURN_TIME; this.nextBot = 1.2; this.nextEvent = 12; this.nextHeavy = 40; this.nextEpic = 70;
    COLORS.forEach((col, k) => {
      for (let i = 0; i < 8; i++) {
        let br, bc, pr, pc;
        if (this.layout === 'field') {
          const top = col === 'y' || col === 'g', base = col === 'r' || col === 'y' ? 0 : 8;
          [br, bc, pr, pc] = top ? [3, base + i, 4, base + i] : [12, base + i, 11, base + i];
        } else { [br, bc] = rot(k, 13, 3 + i); [pr, pc] = rot(k, 12, 3 + i); }
        this.add(col, BACK[i], br, bc);
        const p = this.add(col, 'P', pr, pc); p.sr = pr; p.sc = pc;
      }
    });
  }
  add(color, kind, r, c) {
    const p = { id: this.nextId++, color, ctl: color, kind, r, c, moved: false };
    this.pieces.set(p.id, p); this.board[r * this.N + c] = p; return p;
  }
  at(r, c) { return this.board[r * this.N + c]; }
  ev(...a) { this.events.push(a.map((x) => (typeof x === 'number' ? r2(x) : x))); }
  blocked() { return false; }
  idx(col) { return COLORS.indexOf(col); }
  team(col) { if (!this.teams) return col; return (this.layout === 'field' ? (col === 'r' || col === 'b') : (col === 'r' || col === 'y')) ? 0 : 1; }
  foe(a, b) { return this.team(a) !== this.team(b); }
  ally(col) { return this.layout === 'field' ? { r: 'b', b: 'r', y: 'g', g: 'y' }[col] : COLORS[(this.idx(col) + 2) % 4]; }
  home(col, r, c) {                         // где десанту разрешено высаживаться за этот цвет
    if (this.layout === 'field') { const top = col === 'y' || col === 'g', left = col === 'r' || col === 'y'; return (top ? r >= 4 && r <= 8 : r >= 7 && r <= 11) && (left ? c < 8 : c >= 8); }
    const [rr] = rot((4 - this.idx(col)) % 4, r, c); return rr >= 6 && rr <= 11;
  }
  isBot(col) { return this.levels[this.idx(col)] > 0; }

  moves(p) {
    const out = [], { r, c } = p;
    if (p.frozenUntil > this.t) return out;
    const hit = (t) => this.foe(t.color, p.color) && !(t.shieldUntil > this.t);
    const ok = (rr, cc) => this.valid(rr, cc) && (!this.at(rr, cc) || hit(this.at(rr, cc)));
    if (p.kind === 'P') {
      const [fr, fc] = this.FWD[p.color], [pr, pc] = [fc, -fr];
      const r1 = r + fr, c1 = c + fc;
      if (this.valid(r1, c1) && !this.at(r1, c1)) {
        out.push([r1, c1]);
        const r2_ = r + 2 * fr, c2 = c + 2 * fc;
        if (!p.moved && this.valid(r2_, c2) && !this.at(r2_, c2)) out.push([r2_, c2]);
      }
      for (const s of [1, -1]) {
        const rr = r1 + s * pr, cc = c1 + s * pc;
        if (this.valid(rr, cc)) { const t = this.at(rr, cc); if (t && hit(t)) out.push([rr, cc]); }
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
        while (this.valid(rr, cc)) {
          const t = this.at(rr, cc);
          if (t) { if (hit(t)) out.push([rr, cc]); break; }
          out.push([rr, cc]); rr += dr; cc += dc;
        }
      }
    }
    return out;
  }

  aliveList() { return COLORS.filter((c) => this.alive[c]); }
  hasMoves(col) { for (const p of this.pieces.values()) if (p.ctl === col && this.moves(p).length) return true; return false; }

  eliminate(col, reason) {
    if (!this.alive[col]) return;
    this.alive[col] = false; this.place.push(col);
    const heir = this.teams && this.alive[this.ally(col)] ? this.ally(col) : null;
    for (const p of [...this.pieces.values()]) if (p.ctl === col) {
      if (heir && p.kind !== 'K') { p.ctl = heir; this.ev('inherit', p.c + 0.5, p.r + 0.5, heir); continue; }   // армию погибшего забирает союзник
      this.pieces.delete(p.id); if (this.board[p.r * this.N + p.c] === p) this.board[p.r * this.N + p.c] = null;
      this.ev('kill', p.c + 0.5, p.r + 0.5, p.color, p.kind);
    }
    this.ev('out', col, reason || 'king');
    const left = this.aliveList();
    const teamsLeft = new Set(left.map((c) => this.team(c)));
    if (teamsLeft.size <= 1) { this.finish(left[0] || null, 'king'); }
    else if (this.turn === col) this.advance(col);
  }
  finish(winner, reason) { if (this.over) return; this.over = true; this.winner = winner; this.reason = reason; if (winner) this.place.push(winner); }

  kill(p) {
    if (!this.pieces.has(p.id)) return;
    if (p.shieldUntil > this.t) { this.ev('shieldhit', p.c + 0.5, p.r + 0.5); return; }
    this.pieces.delete(p.id); if (this.board[p.r * this.N + p.c] === p) this.board[p.r * this.N + p.c] = null;
    this.ev('kill', p.c + 0.5, p.r + 0.5, p.color, p.kind);
    if (p.kind === 'K') this.eliminate(p.color, 'king');
  }

  // оценка хода: выигрыш материала минус риск потери, сравнение с лучшим ходом
  moveScore(p, r, c) {
    const t = this.at(r, c), gain = t ? (t.kind === 'K' ? 50 : VAL[t.kind] + 0.3) : 0, th = this.threatened(p, r, c);
    let pen = 0;
    if (th < 99) pen = p.kind === 'K' ? 30 : Math.max(0, VAL[p.kind] - (th >= 20 ? 0 : th * 0.5));
    if (this.mines.has(r * this.N + c) && p.kind !== 'K') pen += VAL[p.kind] + 2;
    return gain - pen;
  }
  rate(p, r, c) {
    let best = -99, mine = 0;
    for (const q of this.pieces.values()) if (q.ctl === p.ctl) for (const [mr, mc] of this.moves(q)) {
      const sc = this.moveScore(q, mr, mc); if (sc > best) best = sc; if (q === p && mr === r && mc === c) mine = sc;
    }
    const v = this.at(r, c), trade = v && v.kind !== 'K' ? VAL[v.kind] - VAL[p.kind] : -99, loss = Math.max(0, best - mine);
    let code;
    if (trade >= 4 && loss <= 1) code = 'brilliant'; else if (trade >= 2 && loss <= 1) code = 'great';
    else if (loss <= 0) code = best > 0.5 ? 'best' : 'good'; else if (loss < 2) code = 'inaccuracy'; else if (loss < 3) code = 'mistake'; else code = 'blunder';
    return { code, fr: p.r, fc: p.c, kind: p.kind, cap: v ? 1 : 0 };
  }
  apply(p, r, c, noRate) {
    const rt = noRate ? null : this.rate(p, r, c);
    const fr = p.r, fc = p.c, victim = this.at(r, c);
    this.board[fr * this.N + fc] = null;
    if (victim) this.kill(victim);
    p.r = r; p.c = c; this.board[r * this.N + c] = p; p.moved = true;
    this.ev('move', fr + 0.5, fc + 0.5, r + 0.5, c + 0.5, victim ? 1 : 0);
    if (rt && this.alive[p.ctl]) {
      this.ev('rate', c + 0.5, r + 0.5, p.ctl, rt.code, rt.fr, rt.fc, r, c, rt.kind, rt.cap);
      const me = p.ctl;
      if (rt.code === 'brilliant' || rt.code === 'great' || rt.code === 'best') this.streak[me]++; else if (rt.code !== 'good') this.streak[me] = 0;
      if (this.streak[me] >= 3) { this.streak[me] = 0; const k = [...this.pieces.values()].find((q) => q.kind === 'K' && q.color === me); if (k) { k.shieldUntil = this.t + 9; this.ev('streak', k.c + 0.5, k.r + 0.5, me); } }
    }
    if (p.kind === 'P') {
      const [fr2, fc2] = this.FWD[p.color];
      if ((r - p.sr) * fr2 + (c - p.sc) * fc2 >= 8) { p.kind = 'Q'; this.ev('upgrade', c + 0.5, r + 0.5, p.color); }
    }
    const k = r * this.N + c;
    if (this.mines.has(k)) { this.mines.delete(k); this.ev('boom', c + 0.5, r + 0.5); if (p.kind !== 'K') this.kill(p); }
    if (this.stars.has(k)) { this.stars.delete(k); this.bonus = true; this.ev('star', c + 0.5, r + 0.5, p.color); }
  }

  advance(from) {
    const i = this.order.indexOf(from);
    for (let s = 1; s <= 4; s++) { const nx = this.order[(i + s) % 4]; if (this.alive[nx]) { this.turn = nx; break; } }
    this.deadline = this.t + TURN_TIME;
    if (this.isBot(this.turn)) this.nextBot = this.t + 0.7 + Math.random() * 0.8;
  }
  afterMove(col) {
    this.moveCount++; this.timeouts[col] = 0;
    if (this.over) return;
    if (this.bonus && this.alive[col]) { this.bonus = false; this.turn = col; this.deadline = this.t + TURN_TIME; this.ev('bonus', col); if (this.isBot(col)) this.nextBot = this.t + 0.9; return; }
    this.bonus = false;
    this.advance(col);
  }
  tryMove(col, f, to) {
    if (this.over || this.turn !== col || !this.alive[col]) return false;
    if (!Array.isArray(f) || !Array.isArray(to)) return false;
    const [fr, fc] = f.map(Number), [tr, tc] = to.map(Number);
    if (![fr, fc, tr, tc].every(Number.isInteger) || !this.valid(fr, fc) || !this.valid(tr, tc)) return false;
    const p = this.at(fr, fc);
    if (!p || p.ctl !== col || !this.moves(p).some(([r, c]) => r === tr && c === tc)) return false;
    this.apply(p, tr, tc); this.afterMove(col); return true;
  }
  legal(col, f) {
    if (!Array.isArray(f)) return [];
    const [r, c] = f.map(Number); if (!this.valid(r, c)) return [];
    const p = this.at(r, c); return p && p.ctl === col ? this.moves(p) : [];
  }
  resign(col) { this.eliminate(col, 'resign'); }

  // ---- бот
  threatened(p, r, c) {                     // минимальная цена врага, который побьёт p на (r,c); 0 - нечем, 99 - король под боем
    const fr = p.r, fc = p.c, v = this.at(r, c);
    this.board[fr * this.N + fc] = null; this.board[r * this.N + c] = p; p.r = r; p.c = c;
    if (v) this.pieces.delete(v.id);
    let cheapest = 99;
    for (const q of this.pieces.values()) {
      if (!this.foe(q.color, p.color) || !this.alive[q.ctl]) continue;
      if (this.moves(q).some(([mr, mc]) => mr === r && mc === c)) cheapest = Math.min(cheapest, q.kind === 'K' ? 20 : VAL[q.kind]);
    }
    if (v) this.pieces.set(v.id, v);
    this.board[r * this.N + c] = v || null; this.board[fr * this.N + fc] = p; p.r = fr; p.c = fc;
    return cheapest;
  }
  // ---- поиск для самых сильных ботов (lv 4): альфа-бета, своя команда максимизирует, чужие минимизируют
  nextOf(col) { const i = this.order.indexOf(col); for (let s = 1; s <= 4; s++) { const nx = this.order[(i + s) % 4]; if (this.alive[nx]) return nx; } return col; }
  evalFor(me) {
    let s = 0; const eks = [];
    for (const q of this.pieces.values()) if (q.kind === 'K' && this.foe(q.ctl, me)) eks.push(q);
    for (const q of this.pieces.values()) {
      let v = q.kind === 'K' ? 300 : VAL[q.kind];
      const friendly = !this.foe(q.ctl, me);
      if (q.kind === 'P') v += 0.05 * Math.abs(q.r - q.sr + q.c - q.sc);
      else if (friendly && q.kind !== 'K' && eks.length) { let d = 99; for (const k of eks) d = Math.min(d, Math.abs(k.r - q.r) + Math.abs(k.c - q.c)); v += (20 - d) * 0.02; }   // тянемся к королям врага
      if (friendly) s += v; else s -= this.teams ? v : v / 2;
    }
    return s;
  }
  tmpMake(p, r, c) {
    const fr = p.r, fc = p.c, v = this.at(r, c), kind = p.kind, moved = p.moved;
    this.board[fr * this.N + fc] = null; if (v) this.pieces.delete(v.id);
    p.r = r; p.c = c; p.moved = true; this.board[r * this.N + c] = p;
    if (kind === 'P') { const [a, b] = this.FWD[p.color]; if ((r - p.sr) * a + (c - p.sc) * b >= 8) p.kind = 'Q'; }
    return { p, fr, fc, v, kind, moved };
  }
  tmpUnmake(u) {
    const { p, fr, fc, v, kind, moved } = u;
    this.board[p.r * this.N + p.c] = v || null; p.kind = kind; p.moved = moved; p.r = fr; p.c = fc; this.board[fr * this.N + fc] = p;
    if (v) this.pieces.set(v.id, v);
  }
  search(depth, col, me, a, b) {
    if (depth === 0 || ++this._nodes > this._budget) return this.evalFor(me);
    const list = [];
    for (const p of [...this.pieces.values()]) if (p.ctl === col) for (const [r, c] of this.moves(p)) { const t = this.at(r, c); list.push([p, r, c, t ? (t.kind === 'K' ? 300 : VAL[t.kind]) : 0]); }
    if (!list.length) return this.search(depth - 1, this.nextOf(col), me, a, b);
    list.sort((x, y) => y[3] - x[3]);
    const maxi = !this.foe(col, me), nx = this.nextOf(col);
    let best = maxi ? -1e9 : 1e9;
    for (const [p, r, c] of list) {
      const u = this.tmpMake(p, r, c), v = this.search(depth - 1, nx, me, a, b); this.tmpUnmake(u);
      if (maxi) { if (v > best) best = v; if (best > a) a = best; } else { if (v < best) best = v; if (best < b) b = best; }
      if (a >= b) break;
    }
    return best;
  }
  botMove() {
    const me = this.turn, lv = this.levels[this.idx(me)], list = [];
    for (const p of this.pieces.values()) if (p.ctl === me) for (const [r, c] of this.moves(p)) list.push({ p, r, c });
    if (!list.length) { this.afterMoveSkip(me); return; }
    const kcap = list.filter((m) => { const t = this.at(m.r, m.c); return t && t.kind === 'K'; });
    let best = null;
    if (kcap.length) best = pick(kcap);
    else if (lv <= 1) { const caps = list.filter((m) => this.at(m.r, m.c)); best = caps.length && Math.random() < 0.5 ? pick(caps) : pick(list); }
    else {
      const noise = lv === 2 ? 0.9 : lv >= 4 ? 0.02 : 0.15; let bs = -1e9; const scored = [];
      for (const m of list) {
        const t = this.at(m.r, m.c), gain = t ? (t.kind === 'K' ? 50 : VAL[t.kind] + 0.3) : 0, k = m.r * this.N + m.c;
        let sc = gain;
        const th = this.threatened(m.p, m.r, m.c);
        if (th < 99) sc -= th <= VAL[m.p.kind] || th >= 20 ? (m.p.kind === 'K' ? 30 : VAL[m.p.kind]) : 0.3;
        if (this.mines.has(k) && m.p.kind !== 'K') sc -= VAL[m.p.kind] + 2;
        if (this.stars.has(k)) sc += 1.3;
        if (m.p.kind === 'P') sc += 0.12;
        const cd = Math.abs(this.cen[0] - m.r) + Math.abs(this.cen[1] - m.c); sc += (this.cmax - cd) * 0.03;
        if (lv >= 3 && t && t.kind !== 'K') { const foes = COLORS.filter((x) => this.alive[x] && x !== me).map((x) => [...this.pieces.values()].filter((q) => q.color === x).length); if (foes.length && foes[0] > 0) sc += 0.05; }
        sc += Math.random() * noise;
        scored.push({ m, sc });
        if (sc > bs) { bs = sc; best = m; }
      }
      if (lv >= 4) {                               // «монстр»: перепроверяем лучшие кандидаты поиском на ход вперёд для всех
        scored.sort((x, y) => y.sc - x.sc); let top = -1e9;
        for (const e of scored.slice(0, 6)) {
          const u = this.tmpMake(e.m.p, e.m.r, e.m.c); this._nodes = 0; this._budget = 900;
          const v = this.search(3, this.nextOf(me), me, -1e9, 1e9); this.tmpUnmake(u);
          const f = v + e.sc * 0.25; if (f > top) { top = f; best = e.m; }
        }
      }
    }
    this.apply(best.p, best.r, best.c); this.afterMove(me);
  }
  afterMoveSkip(col) { this.advance(col); }
  autoMove() {
    const me = this.turn, list = [];
    for (const p of this.pieces.values()) if (p.ctl === me) for (const [r, c] of this.moves(p)) list.push({ p, r, c });
    if (!list.length) { this.advance(me); return; }
    const m = pick(list), n = this.timeouts[me] + 1;
    this.apply(m.p, m.r, m.c); this.afterMove(me); this.timeouts[me] = n;
  }

  // ---- хаос
  empty() {
    const out = [];
    for (let r = 0; r < this.N; r++) for (let c = 0; c < this.N; c++) if (this.valid(r, c) && !this.at(r, c) && !this.mines.has(r * this.N + c) && !this.stars.has(r * this.N + c)) out.push([r, c]);
    return out;
  }
  nonKings() { return [...this.pieces.values()].filter((q) => q.kind !== 'K'); }
  spawn() {
    const crowd = this.nonKings().length, free = this.empty();
    let kind = pick(['shield', 'shield', 'freeze', 'freeze', 'evolve', 'evolve', 'mine', 'mine', 'star', 'star', 'party', 'paradrop', 'paradrop', 'timewarp', 'ufo', 'defect', 'portal']);
    if (this.t >= this.nextEpic && crowd >= 30 && Math.random() < 0.6) { kind = 'normandy'; this.nextEpic = this.t + 110 + Math.random() * 60; this.nextHeavy = Math.max(this.nextHeavy, this.t + 25); }
    else if (this.t >= this.nextHeavy && crowd >= 24 && Math.random() < 0.6) { kind = pick(['bolt', 'bolt', 'meteor']); this.nextHeavy = this.t + 30 + Math.random() * 16; }
    const nk = this.nonKings();
    if (kind === 'shield') { const ts = [...this.pieces.values()].filter((q) => !(q.shieldUntil > this.t)); if (ts.length) { const q = pick(ts); q.shieldUntil = this.t + 10; this.ev('shield', q.c + 0.5, q.r + 0.5); } }
    else if (kind === 'freeze') { const ts = nk.filter((q) => !(q.frozenUntil > this.t)); if (ts.length) { const q = pick(ts); q.frozenUntil = this.t + 9; this.ev('freeze', q.c + 0.5, q.r + 0.5); } }
    else if (kind === 'evolve' && nk.length) { const q = pick(nk), to = pick(['N', 'B', 'R', 'Q'].filter((x) => x !== q.kind)); q.kind = to; this.ev('evolve', q.c + 0.5, q.r + 0.5, q.color, to); }
    else if (kind === 'mine' && free.length && this.mines.size < 5) { const [r, c] = pick(free); this.mines.add(r * this.N + c); this.ev('minespawn', c + 0.5, r + 0.5); }
    else if (kind === 'star' && free.length && this.stars.size < 1) { const zone = free.filter(([r, c]) => Math.abs(this.cen[0] - r) < this.box[0] && Math.abs(this.cen[1] - c) < this.box[1]); const [r, c] = pick(zone.length ? zone : free); this.stars.add(r * this.N + c); this.ev('starspawn', c + 0.5, r + 0.5); }
    else if (kind === 'party') this.ev('party');
    else if (kind === 'timewarp') { this.advance(this.turn); this.ev('timewarp', this.turn); }
    else if (kind === 'ufo' && nk.length && free.length) { const q = pick(nk), [r, c] = pick(free), fr = q.r, fc = q.c; this.board[fr * this.N + fc] = null; q.r = r; q.c = c; this.board[r * this.N + c] = q; this.ev('ufo', fc + 0.5, fr + 0.5, c + 0.5, r + 0.5); }
    else if (kind === 'defect' && nk.length) { const q = pick(nk.filter((x) => x.kind !== 'P')) || null; if (q) { const others = this.aliveList().filter((x) => x !== q.color && this.foe(x, q.color)); if (!others.length) return; q.color = pick(others); q.ctl = q.color; this.ev('defect', q.c + 0.5, q.r + 0.5, q.color); } }
    else if (kind === 'portal' && this.pieces.size >= 2) { const all = [...this.pieces.values()], a = pick(all); let b = pick(all); while (b === a) b = pick(all); const [ar, ac] = [a.r, a.c]; this.board[a.r * this.N + a.c] = b; this.board[b.r * this.N + b.c] = a; a.r = b.r; a.c = b.c; b.r = ar; b.c = ac; this.ev('portal', a.c + 0.5, a.r + 0.5, b.c + 0.5, b.r + 0.5); }
    else if (kind === 'paradrop') this.drop(1);
    else if (kind === 'bolt' && nk.length) { const t = pick(nk); this.strikes.push({ type: 'bolt', r: t.r, c: t.c, left: 0.8, total: 0.8 }); this.ev('warn', t.c + 0.5, t.r + 0.5, 'bolt'); }
    else if (kind === 'meteor') { let r, c; do { r = Math.floor(Math.random() * this.N); c = Math.floor(Math.random() * this.N); } while (!this.valid(r, c)); this.strikes.push({ type: 'meteor', r, c, left: 2, total: 2 }); this.ev('warn', c + 0.5, r + 0.5, 'meteor'); }
    else if (kind === 'normandy') {
      this.ev('normandy');
      for (let i = 0; i < 6; i++) {
        const t = nk.length ? pick(nk) : null; let r, c;
        if (t && Math.random() < 0.5) { r = t.r; c = t.c; } else do { r = Math.floor(Math.random() * this.N); c = Math.floor(Math.random() * this.N); } while (!this.valid(r, c));
        const d = 1.1 + i * 0.45; this.strikes.push({ type: 'air', r, c, left: d, total: d }); this.ev('shellwarn', c + 0.5, r + 0.5, i);
      }
      this.later.push({ at: this.t + 4.2, fn: () => this.drop(2, true) });
    }
  }
  // десант: отстающим достаются новые фигуры (all - каждому живому)
  drop(n, all) {
    const cnt = {}; for (const c of this.aliveList()) cnt[c] = 0;
    for (const q of this.pieces.values()) if (cnt[q.color] !== undefined) cnt[q.color]++;
    const maxc = Math.max(...Object.values(cnt));
    const targets = all ? this.aliveList() : this.aliveList().filter((c) => cnt[c] <= maxc - 4).slice(0, 2);
    for (const col of targets) {
      let spots = this.empty().filter(([r, c]) => this.home(col, r, c));
      for (let i = 0; i < n + (all && cnt[col] + 5 <= maxc ? 1 : 0) && spots.length; i++) {
        const [r, c] = spots.splice(Math.floor(Math.random() * spots.length), 1)[0];
        const p = this.add(col, pick(['P', 'P', 'N', 'B']), r, c); if (p.kind === 'P') { p.sr = r; p.sc = c; } this.ev('land', c + 0.5, r + 0.5, col);
      }
    }
  }

  update(dt) {
    if (this.over) return;
    this.t += dt;
    if (this.t > MAX_GAME) { this.finish(null, 'time'); return; }
    if (this.later.length) { for (const l of this.later.filter((x) => this.t >= x.at)) l.fn(); this.later = this.later.filter((x) => this.t < x.at); }
    const me = this.turn;
    if (this.isBot(me)) { if (this.t >= this.nextBot) this.botMove(); }
    else if (this.t >= this.deadline) {
      if (this.timeouts[me] >= MAX_AFK) { this.eliminate(me, 'timeout'); }
      else { this.ev('timeout', me); this.autoMove(); }
    } else if (!this.hasMovesCached(me)) this.advance(me);
    if (this.t >= this.nextEvent) { this.spawn(); this.nextEvent = this.t + 7 + Math.random() * 6; }
    for (const k of this.strikes) {
      k.left -= dt; if (k.left > 0) continue;
      const x = k.c + 0.5, y = k.r + 0.5; this.ev(k.type === 'air' ? 'hit' : k.type, x, y);
      const t = this.at(k.r, k.c); if (t && t.kind !== 'K') this.kill(t);
    }
    this.strikes = this.strikes.filter((k) => k.left > 0);
  }
  hasMovesCached(col) { if (this.t < (this._chk || 0)) return true; this._chk = this.t + 1; return this.hasMoves(col); }

  snapshot() {
    const ev = this.events; this.events = [];
    return {
      t: 'snap4', teams: this.teams, L: this.layout, n: this.N, turn: this.turn, over: this.over, mc: this.moveCount,
      tl: this.isBot(this.turn) ? null : Math.max(0, Math.round(this.deadline - this.t)),
      alive: COLORS.filter((c) => this.alive[c]),
      p: [...this.pieces.values()].map((p) => [p.id, p.r, p.c, p.color, p.kind, p.ctl]),
      m: [...this.mines].map((k) => [Math.floor(k / this.N), k % this.N]),
      y: [...this.stars].map((k) => [Math.floor(k / this.N), k % this.N]),
      z: [...this.pieces.values()].filter((q) => q.frozenUntil > this.t).map((q) => [q.r, q.c, r2(q.frozenUntil - this.t)]),
      h: [...this.pieces.values()].filter((q) => q.shieldUntil > this.t).map((q) => [q.r, q.c, r2(q.shieldUntil - this.t)]),
      k: this.strikes.map((k) => [k.type, k.r, k.c, r2(k.left), k.total]),
      ev,
    };
  }
}
module.exports = { Match4, COLORS, N, valid, rot };

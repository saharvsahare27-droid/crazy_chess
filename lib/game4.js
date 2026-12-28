'use strict';
// ChessWow v3 на четверых и 2×2:
// крест 14x14, поле 16x10 («Битва»), карты + мифики, кладбище и воскрешение,
// души и 4 ветки прокачки, комбо, крафт, распыление, кровавая жертва,
// подарок союзнику (в 2×2), болиды, мутаторы, ветераны, стикеры, ачивки.
const N = 14, TURN_TIME = 30, MAX_AFK = 3, MAX_GAME = 1200;
const VAL = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
const COLORS = ['r', 'b', 'y', 'g'];            // порядок хода (крест): низ, лево, верх, право
const BACK = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const r2 = (x) => Math.round(x * 100) / 100;
const valid = (r, c) => r >= 0 && c >= 0 && r < N && c < N && !((r < 3 || r > 10) && (c < 3 || c > 10));
const rot = (k, r, c) => { for (let i = 0; i < k; i++) [r, c] = [c, N - 1 - r]; return [r, c]; };
const FWD = { r: [-1, 0], b: [0, 1], y: [1, 0], g: [0, -1] };

const SPELLS4 = [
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
  { type: 'resurrect', w: 3, target: 'empty' },
  { type: 'car', w: 2, target: 'row' },
  { type: 'bomb', w: 2, target: 'empty' },
  { type: 'tornado', w: 1, target: 'enemy' },
  { type: 'swap', w: 2, target: 'ally' },
  { type: 'clone', w: 1, target: 'ally' },
  { type: 'pickpocket', w: 1, target: 'instant' },
  { type: 'reflect', w: 2, target: 'instant' },
  { type: 'tax', w: 2, target: 'instant' },
  { type: 'berserk', w: 2, target: 'ally' },
  { type: 'emp', w: 1, target: 'instant' },
];
const MYTHICS4 = [
  { type: 'mythic_armageddon', target: 'instant', mythic: true },
  { type: 'mythic_zero', target: 'instant', mythic: true },
  { type: 'mythic_throne', target: 'instant', mythic: true },
];
const EVENT_CARDS4 = [
  { type: 'ev_gravity', w: 2, target: 'dir', cost: 2 },
  { type: 'ev_air', w: 2, target: 'row', cost: 2 },
  { type: 'ev_normandy', w: 2, target: 'instant', cost: 2 },
  { type: 'ev_risen', w: 2, target: 'instant', cost: 2 },
  { type: 'ev_ufo', w: 2, target: 'enemy', cost: 1 },
  { type: 'ev_party', w: 2, target: 'instant', cost: 0 },
];
const EV4_BY_TYPE = Object.fromEntries(EVENT_CARDS4.map((s) => [s.type, s]));
const EV4_W = EVENT_CARDS4.reduce((s, x) => s + x.w, 0);
function pickEventCard4() {
  let r = Math.random() * EV4_W;
  for (const sp of EVENT_CARDS4) { r -= sp.w; if (r <= 0) return sp; }
  return EVENT_CARDS4[0];
}
const EV_CRAFT_CARDS = 2;
const EV_CRAFT_SOULS = 4;
const SPELL4_BY = Object.fromEntries([...SPELLS4, ...MYTHICS4].map((s) => [s.type, s]));
const OFFENSIVE4 = new Set(['meteor', 'bolt', 'freeze', 'defect', 'tornado', 'emp', 'tax', 'pickpocket']);
const SPELL4_W = SPELLS4.reduce((s, x) => s + x.w, 0);
function pickSpell4() {
  let r = Math.random() * SPELL4_W;
  for (const sp of SPELLS4) { r -= sp.w; if (r <= 0) return sp; }
  return SPELLS4[0];
}
const REVIVE_COST = { P: 2, N: 4, B: 4, R: 6, Q: 10 };
const GRAVE_ORDER = { Q: 5, R: 4, B: 3, N: 3, P: 1 };
const ALLOWED_STICKERS = new Set(['skull', 'clown', 'f', 'fire', 'clap']);
const TREE_NODES4 = {
  blood_1: { cost: 2, req: null },
  blood_2: { cost: 5, req: 'blood_1' },
  blood_3: { cost: 9, req: 'blood_2' },
  magic_1: { cost: 2, req: null },
  magic_2: { cost: 5, req: 'magic_1' },
  magic_3: { cost: 8, req: 'magic_2' },
  guard_1: { cost: 2, req: null },
  guard_2: { cost: 5, req: 'guard_1' },
  guard_3: { cost: 10, req: 'guard_2' },
  necro_1: { cost: 3, req: null },
  necro_2: { cost: 6, req: 'necro_1' },
  necro_3: { cost: 10, req: 'necro_2' },
};

function normMut4(m) {
  const src = m && typeof m === 'object' ? m : {};
  const tt = [20, 30, 45, 60].includes(Number(src.turnTime)) ? Number(src.turnTime) : TURN_TIME;
  return { turbo: !!src.turbo, rich: !!src.rich, draft: !!src.draft, nolimit: !!src.nolimit, classic: !!src.classic, turnTime: tt };
}

class Match4 {
  constructor(levels, mode, mut) {
    this.layout = mode === 'field' ? 'field' : 'cross';
    this.teams = !!mode;
    this.mut = normMut4(mut);
    this.turnTime = this.mut.turnTime;
    if (this.layout === 'field') {
      this.N = 16;
      this.valid = (r, c) => r >= 3 && r <= 12 && c >= 0 && c < 16;
      this.FWD = { r: [-1, 0], b: [-1, 0], y: [1, 0], g: [1, 0] };
      this.order = ['r', 'y', 'b', 'g'];
      this.cen = [7.5, 7.5]; this.box = [3, 6]; this.cmax = 15;
    } else {
      this.N = 14; this.valid = valid; this.FWD = FWD; this.order = COLORS; this.cen = [6.5, 6.5]; this.box = [5, 5]; this.cmax = 13;
    }
    this.levels = levels || [0, 0, 0, 0];
    this.board = new Array(this.N * this.N).fill(null);
    this.pieces = new Map();
    this.nextId = 1; this.t = 0; this.turn = this.order[0]; this.over = false; this.winner = null; this.reason = null;
    this.alive = { r: true, b: true, y: true, g: true };
    this.place = [];
    this.mines = new Set(); this.mineOwners = new Map(); this.stars = new Set(); this.strikes = []; this.later = []; this.bonus = false;
    this.cars = []; this.bombs = []; this.planes = []; this.gravWarn = null;
    this.events = []; this.moveCount = 0;
    this.timeouts = { r: 0, b: 0, y: 0, g: 0 };
    this.streak = { r: 0, b: 0, y: 0, g: 0 };
    this.deadline = this.turnTime;
    const tb = this.mut.turbo;
    this.nextBot = 1.1; this.nextEvent = tb ? 4 : 11; this.nextHeavy = tb ? 16 : 38; this.nextEpic = tb ? 26 : 65;

    this.hands = { r: [], b: [], y: [], g: [] };
    this.evCard = { r: null, b: null, y: null, g: null };
    this.nextCardId = 1;
    const startSouls = this.mut.rich ? 10 : 0;
    this.souls = { r: startSouls, b: startSouls, y: startSouls, g: startSouls };
    this.upg = { r: new Set(), b: new Set(), y: new Set(), g: new Set() };
    this.totem = { r: false, b: false, y: false, g: false };
    this.reflect = { r: false, b: false, y: false, g: false };
    this.empUntil = { r: 0, b: 0, y: 0, g: 0 };
    this.spellsUsed = { r: 0, b: 0, y: 0, g: 0 };
    this.grave = { r: [], b: [], y: [], g: [] };
    this.nextGraveId = 1;
    this.pity = { r: 0, b: 0, y: 0, g: 0 };
    this.combo = { r: 0, b: 0, y: 0, g: 0 };
    this.lastKillT = { r: -99, b: -99, y: -99, g: -99 };
    this.stickerAt = { r: 0, b: 0, y: 0, g: 0 };
    this.stats = {};
    this.bestPiece = { r: null, b: null, y: null, g: null };
    for (const c of COLORS) {
      this.stats[c] = { carKills: 0, carDeaths: 0, bombKills: 0, revives: 0, spellsCast: 0, evCast: 0, soulsEarned: startSouls, gifts: 0, crafts: 0 };
    }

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
    if (this.mut.draft) {
      for (const col of COLORS) for (let i = 0; i < 3; i++) this.grantCard(col, null, true);
    }
  }
  add(color, kind, r, c, extra) {
    const p = Object.assign({ id: this.nextId++, color, ctl: color, kind, r, c, moved: false, kills: 0 }, extra || null);
    this.pieces.set(p.id, p); this.board[r * this.N + c] = p; return p;
  }
  at(r, c) { return this.board[r * this.N + c]; }
  ev(...a) { this.events.push(a.map((x) => (typeof x === 'number' ? r2(x) : x))); }
  blocked() { return false; }
  idx(col) { return COLORS.indexOf(col); }
  team(col) { if (!this.teams) return col; return (this.layout === 'field' ? (col === 'r' || col === 'b') : (col === 'r' || col === 'y')) ? 0 : 1; }
  foe(a, b) { return this.team(a) !== this.team(b); }
  ally(col) { return this.layout === 'field' ? { r: 'b', b: 'r', y: 'g', g: 'y' }[col] : COLORS[(this.idx(col) + 2) % 4]; }
  home(col, r, c) {
    if (this.layout === 'field') { const top = col === 'y' || col === 'g', left = col === 'r' || col === 'y'; return (top ? r >= 4 && r <= 8 : r >= 7 && r <= 11) && (left ? c < 8 : c >= 8); }
    const [rr] = rot((4 - this.idx(col)) % 4, r, c); return rr >= 6 && rr <= 11;
  }
  isBot(col) { return this.levels[this.idx(col)] > 0; }

  hasUpg(col, node) { return this.upg[col] && this.upg[col].has(node); }
  maxHand(col) { return this.mut.nolimit ? 99 : (this.hasUpg(col, 'magic_1') ? 5 : 3); }
  maxSpellsPerTurn(col) { return this.hasUpg(col, 'magic_3') ? 2 : 1; }
  pawnCardChance(col) { return this.hasUpg(col, 'magic_2') ? 0.8 : 0.5; }
  cardsView(col) { return (this.hands[col] || []).map((c) => ({ id: c.id, type: c.type, target: c.target, mythic: !!c.mythic })); }
  evCardView(col) {
    const c = this.evCard[col];
    return c ? { id: c.id, type: c.type, target: c.target, cost: c.cost } : null;
  }
  evDropChance() { return this.mut.turbo ? 0.14 : 0.07; }
  grantEventCard(col, forcedType = null) {
    if (this.over || !this.alive[col] || this.evCard[col]) return false;
    const sp = (forcedType && EV4_BY_TYPE[forcedType]) || pickEventCard4();
    this.evCard[col] = { id: this.nextCardId++, type: sp.type, target: sp.target, cost: sp.cost };
    this.ev('evcard', col, sp.type);
    return true;
  }
  craftEventCard(col) {
    if (this.over || !this.alive[col] || this.empUntil[col] > this.t || this.evCard[col]) return false;
    if (this.souls[col] < EV_CRAFT_SOULS) return false;
    const hand = this.hands[col];
    const nonM = hand.map((c, i) => ({ c, i })).filter((x) => !x.c.mythic);
    if (nonM.length < EV_CRAFT_CARDS && hand.length < EV_CRAFT_CARDS) return false;
    const idxs = (nonM.length >= EV_CRAFT_CARDS ? nonM.slice(0, EV_CRAFT_CARDS).map((x) => x.i) : [0, 1]).sort((a, b) => b - a);
    for (const i of idxs) hand.splice(i, 1);
    this.souls[col] -= EV_CRAFT_SOULS;
    if (this.stats[col]) this.stats[col].crafts++;
    return this.grantEventCard(col);
  }
  salvageEventCard(col) {
    if (this.over || !this.alive[col] || !this.evCard[col]) return false;
    this.evCard[col] = null;
    this.souls[col] += 3;
    if (this.stats[col]) this.stats[col].soulsEarned += 3;
    this.ev('salvage', col, 3);
    return true;
  }
  triggerGravity(dir) {
    const [dr, dc] = dir === 'up' ? [-1, 0] : dir === 'down' ? [1, 0] : dir === 'left' ? [0, -1] : [0, 1];
    const rOrd = [], cOrd = [];
    for (let i = 0; i < this.N; i++) { rOrd.push(dr > 0 ? this.N - 1 - i : i); cOrd.push(dc > 0 ? this.N - 1 - i : i); }
    for (const r of rOrd) for (const c of cOrd) {
      if (!this.valid(r, c)) continue;
      const p = this.at(r, c);
      if (!p || (p.frozenUntil && p.frozenUntil > this.t)) continue;
      let nr = r, nc = c;
      while (true) {
        const rr = nr + dr, cc = nc + dc;
        if (!this.valid(rr, cc) || this.at(rr, cc)) break;
        nr = rr; nc = cc;
      }
      if (nr !== r || nc !== c) {
        this.board[r * this.N + c] = null;
        p.r = nr; p.c = nc;
        this.board[nr * this.N + nc] = p;
        const k = nr * this.N + nc;
        if (this.mines.has(k) && p.kind !== 'K') {
          const mo = this.mineOwners.get(k) || null;
          this.mines.delete(k); this.mineOwners.delete(k);
          this.ev('boom', nc + 0.5, nr + 0.5);
          this.kill(p, mo, 'bomb');
        }
      }
    }
    this.ev('gravity', dir);
  }
  castEventCard(col, arg) {
    if (this.over || this.turn !== col || !this.alive[col] || this.empUntil[col] > this.t) return false;
    const card = this.evCard[col];
    if (!card || this.souls[col] < card.cost) return false;
    let tr = -1, tc = -1;
    if (card.type === 'ev_gravity') {
      if (!['up', 'down', 'left', 'right'].includes(arg) || this.gravWarn) return false;
    } else if (card.type === 'ev_air') {
      if (!Array.isArray(arg)) return false;
      [tr, tc] = arg.map(Number);
      if (!Number.isInteger(tr) || (this.layout === 'field' ? (tr < 3 || tr > 12) : (tr < 0 || tr >= this.N))) return false;
      if (this.planes.length >= 2) return false;
    } else if (card.type === 'ev_ufo') {
      if (!Array.isArray(arg)) return false;
      [tr, tc] = arg.map(Number);
      if (!Number.isInteger(tr) || !Number.isInteger(tc) || !this.valid(tr, tc)) return false;
      const t = this.at(tr, tc);
      if (!t || !this.foe(t.color, col) || t.kind === 'K') return false;
      if (!this.empty().length) return false;
      if (this.reflect[t.ctl]) {
        const def = t.ctl; this.reflect[def] = false;
        this.souls[col] -= card.cost; this.evCard[col] = null;
        if (this.stats[col]) this.stats[col].evCast++;
        this.ev('reflect', def, card.type);
        const myNk = [...this.pieces.values()].filter((q) => q.ctl === col && q.kind !== 'K');
        if (myNk.length) { const vic = pick(myNk); this.strikes.push({ type: 'bolt', r: vic.r, c: vic.c, left: 0.55, total: 0.55, rad: 0, owner: def }); this.ev('warn', vic.c + 0.5, vic.r + 0.5, 'bolt'); }
        return true;
      }
    } else if (card.type === 'ev_risen') {
      if (!this.aliveList().some((c) => this.grave[c].length > 0)) return false;
    }
    if (card.type === 'ev_gravity') {
      this.gravWarn = { dir: arg, left: 2.0, total: 2.0 };
      this.ev('gravwarn', arg);
    } else if (card.type === 'ev_air') {
      const d = (Number.isInteger(tc) && tc >= this.N / 2) ? -1 : 1;
      this.planes.push({ x: d > 0 ? -1.5 : this.N + 1.5, row: tr, d, last: null, owner: col });
      this.ev('plane', 0, 0);
    } else if (card.type === 'ev_normandy') {
      this.ev('normandy');
      const foes = [...this.pieces.values()].filter((x) => this.foe(x.color, col) && x.kind !== 'K');
      for (let i = 0; i < 6; i++) {
        const t = foes.length ? pick(foes) : null; let r, c;
        if (t && Math.random() < 0.7) { r = t.r; c = t.c; } else do { r = Math.floor(Math.random() * this.N); c = Math.floor(Math.random() * this.N); } while (!this.valid(r, c));
        const d = 1.0 + i * 0.42; this.strikes.push({ type: 'air', r, c, left: d, total: d, rad: 0, owner: col }); this.ev('shellwarn', c + 0.5, r + 0.5, i);
      }
      this.later.push({ at: this.t + 3.9, fn: () => this.drop(2, true) });
    } else if (card.type === 'ev_risen') {
      let any = false;
      for (const cc of this.aliveList()) {
        const entry = this.strongestInGrave(cc); if (!entry) continue;
        const pool = this.empty().filter(([r, c2]) => this.home(cc, r, c2));
        const spots = pool.length ? pool : this.empty(); if (!spots.length) continue;
        const [rr, c2] = pick(spots); this.revivePiece(cc, entry, rr, c2, cc === col ? 7 : 0); any = true;
      }
      if (!any) return false;
      this.ev('risen');
    } else if (card.type === 'ev_ufo') {
      const t = this.at(tr, tc), [nr, nc] = pick(this.empty());
      this.board[tr * this.N + tc] = null; t.r = nr; t.c = nc; this.board[nr * this.N + nc] = t;
      this.ev('ufo', tc + 0.5, tr + 0.5, nc + 0.5, nr + 0.5);
    } else if (card.type === 'ev_party') {
      this.ev('party');
      this.souls[col] += 2;
      if (this.stats[col]) this.stats[col].soulsEarned += 2;
      const free = this.empty();
      if (free.length && this.stars.size < 2) {
        const zone = free.filter(([r, c2]) => Math.abs(this.cen[0] - r) < this.box[0] && Math.abs(this.cen[1] - c2) < this.box[1]);
        const [sr, sc] = pick(zone.length ? zone : free); this.stars.add(sr * this.N + sc); this.ev('starspawn', sc + 0.5, sr + 0.5);
      }
    } else return false;
    this.souls[col] -= card.cost;
    this.evCard[col] = null;
    if (this.stats[col]) this.stats[col].evCast++;
    return true;
  }

  reviveCost(col, kind) { return Math.max(1, (REVIVE_COST[kind] || 2) - (this.hasUpg(col, 'necro_1') ? 1 : 0)); }
  reviveCostMap(col) { return { P: this.reviveCost(col, 'P'), N: this.reviveCost(col, 'N'), B: this.reviveCost(col, 'B'), R: this.reviveCost(col, 'R'), Q: this.reviveCost(col, 'Q') }; }
  reviveSquareOk(col, r, c) {
    if (!this.valid(r, c) || this.at(r, c)) return false;
    const k = r * this.N + c;
    if (this.mines.has(k) || this.stars.has(k)) return false;
    if (!this.hasUpg(col, 'necro_2') && !this.home(col, r, c)) return false;
    return true;
  }
  strongestInGrave(col) {
    const g = this.grave[col];
    if (!g.length) return null;
    let best = g[0];
    for (const item of g) if ((GRAVE_ORDER[item.kind] || 0) > (GRAVE_ORDER[best.kind] || 0)) best = item;
    return best;
  }
  revivePiece(col, entry, r, c, shieldSec) {
    if (entry) {
      const i = this.grave[col].indexOf(entry);
      if (i >= 0) this.grave[col].splice(i, 1);
    }
    const kind = entry ? entry.kind : 'P';
    const p = this.add(col, kind, r, c, { revived: true });
    if (kind === 'P') { p.sr = r; p.sc = c; }
    const sh = shieldSec || (this.hasUpg(col, 'necro_1') ? 7 : 0);
    if (sh > 0) p.shieldUntil = this.t + sh;
    if (this.stats[col]) this.stats[col].revives++;
    this.ev('revive', c + 0.5, r + 0.5, col, kind);
    return p;
  }
  addSouls(col, victim, extra = 0, cause = null) {
    if (!this.souls[col] && this.souls[col] !== 0) return;
    if (this.t - this.lastKillT[col] <= 12) this.combo[col] = Math.min(9, this.combo[col] + 1);
    else this.combo[col] = 1;
    this.lastKillT[col] = this.t;
    const cb = this.combo[col] >= 3 ? 2 : this.combo[col] === 2 ? 1 : 0;
    const mult = victim.kills >= 3 ? 2 : 1;
    const flat = victim.kills === 2 ? 2 : 0;
    const gain = (VAL[victim.kind] || 1) * mult + flat + (this.hasUpg(col, 'blood_1') ? 1 : 0) + cb + extra;
    this.souls[col] += gain;
    if (this.stats[col]) {
      this.stats[col].soulsEarned += gain;
      if (cause === 'car') this.stats[col].carKills++;
      if (cause === 'bomb') this.stats[col].bombKills++;
    }
    this.ev('soul', victim.c + 0.5, victim.r + 0.5, col, gain);
    if (this.combo[col] >= 2) this.ev('combo', col, this.combo[col], cb);
  }
  grantCard(col, forcedType = null, quiet = false) {
    if (this.over || !this.alive[col]) return false;
    const sp = (forcedType && SPELL4_BY[forcedType]) || pickSpell4();
    if (!sp.mythic && this.hands[col].length >= this.maxHand(col)) {
      if (!quiet) this.ev('cardfull', col);
      return false;
    }
    this.hands[col].push({ id: this.nextCardId++, type: sp.type, target: sp.target, mythic: !!sp.mythic });
    if (!quiet) this.ev('card', col, sp.type);
    return true;
  }
  grantMythic(col) {
    const sp = pick(MYTHICS4);
    this.hands[col].push({ id: this.nextCardId++, type: sp.type, target: sp.target, mythic: true });
    this.ev('mythic', col, sp.type);
    return sp;
  }
  salvageCard(col, cardId) {
    if (this.over || !this.alive[col]) return false;
    const i = this.hands[col].findIndex((c) => c.id === Number(cardId));
    if (i < 0) return false;
    const gain = this.hands[col][i].mythic ? 3 : 1;
    this.hands[col].splice(i, 1);
    this.souls[col] += gain;
    if (this.stats[col]) this.stats[col].soulsEarned += gain;
    this.ev('salvage', col, gain);
    return true;
  }
  craftMythic(col, cardIds) {
    if (this.over || !this.alive[col] || this.empUntil[col] > this.t) return false;
    const hand = this.hands[col];
    let idxs = [];
    if (Array.isArray(cardIds) && cardIds.length === 3) {
      const seen = new Set();
      for (const cid of cardIds) {
        const i = hand.findIndex((c) => c.id === Number(cid) && !seen.has(c.id));
        if (i < 0) return false;
        seen.add(hand[i].id); idxs.push(i);
      }
    } else {
      const nonM = hand.map((c, i) => ({ c, i })).filter((x) => !x.c.mythic);
      if (nonM.length >= 3) idxs = nonM.slice(0, 3).map((x) => x.i);
      else if (hand.length >= 3) idxs = [0, 1, 2];
      else return false;
    }
    idxs.sort((a, b) => b - a);
    for (const i of idxs) hand.splice(i, 1);
    if (this.stats[col]) this.stats[col].crafts++;
    this.grantMythic(col);
    return true;
  }
  sacrificePiece(col, pos) {
    if (this.over || !this.alive[col] || !Array.isArray(pos)) return false;
    const [r, c] = pos.map(Number);
    if (!Number.isInteger(r) || !Number.isInteger(c) || !this.valid(r, c)) return false;
    const p = this.at(r, c);
    if (!p || p.ctl !== col || p.kind === 'K') return false;
    const gain = (VAL[p.kind] || 1) + 1;
    this.pieces.delete(p.id); this.board[r * this.N + c] = null;
    this.grave[col].push({ gid: this.nextGraveId++, kind: p.kind, at: Math.round(this.t) });
    if (this.grave[col].length > 30) this.grave[col].shift();
    this.souls[col] += gain;
    if (this.stats[col]) this.stats[col].soulsEarned += gain;
    this.ev('sacrifice', c + 0.5, r + 0.5, col, gain);
    return true;
  }
  reviveFromGrave(col, gid, to) {
    if (this.over || !this.alive[col] || !Array.isArray(to)) return false;
    const [tr, tc] = to.map(Number);
    if (!Number.isInteger(tr) || !Number.isInteger(tc) || !this.reviveSquareOk(col, tr, tc)) return false;
    const entry = this.grave[col].find((x) => x.gid === Number(gid));
    if (!entry) return false;
    const cost = this.reviveCost(col, entry.kind);
    if (this.souls[col] < cost) return false;
    this.souls[col] -= cost;
    this.revivePiece(col, entry, tr, tc);
    return true;
  }
  giftAlly(col, kind) {
    if (!this.teams || this.over || !this.alive[col]) return false;
    const ally = this.ally(col);
    if (!this.alive[ally]) return false;
    if (kind === 'shield') {
      if (this.souls[col] < 2) return false;
      const king = [...this.pieces.values()].find((q) => q.kind === 'K' && q.color === ally);
      if (!king) return false;
      this.souls[col] -= 2;
      king.shieldUntil = Math.max(king.shieldUntil || 0, this.t + 10);
      if (this.stats[col]) this.stats[col].gifts++;
      this.ev('shield', king.c + 0.5, king.r + 0.5);
      this.ev('gift', col, ally, 'shield');
      return true;
    }
    if (this.souls[col] < 1) return false;
    this.souls[col] -= 1;
    this.souls[ally] += 1;
    if (this.stats[col]) this.stats[col].gifts++;
    this.ev('gift', col, ally, 'soul');
    return true;
  }
  sendSticker(col, r, c, code) {
    if (!ALLOWED_STICKERS.has(code)) return false;
    if (this.t - (this.stickerAt[col] || 0) < 0.8) return false;
    const rr = Number(r), cc = Number(c);
    if (!Number.isInteger(rr) || !Number.isInteger(cc) || !this.valid(rr, cc)) return false;
    this.stickerAt[col] = this.t;
    this.ev('sticker', cc + 0.5, rr + 0.5, code, col);
    return true;
  }

  moves(p) {
    const out = [], { r, c } = p;
    if (p.frozenUntil > this.t) return out;
    const hit = (t) => this.foe(t.color, p.color) && !(t.shieldUntil > this.t);
    const ok = (rr, cc) => this.valid(rr, cc) && (!this.at(rr, cc) || hit(this.at(rr, cc)));
    if (p.berserk) {
      const seen = new Set();
      const pushU = (rr, cc) => { const k = rr * this.N + cc; if (!seen.has(k)) { seen.add(k); out.push([rr, cc]); } };
      for (const [dr, dc] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) if (ok(r + dr, c + dc)) pushU(r + dr, c + dc);
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        let rr = r + dr, cc = c + dc;
        while (this.valid(rr, cc)) {
          const t = this.at(rr, cc);
          if (t) { if (hit(t)) pushU(rr, cc); break; }
          pushU(rr, cc); rr += dr; cc += dc;
        }
      }
      return out;
    }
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
      if (heir && p.kind !== 'K') { p.ctl = heir; this.ev('inherit', p.c + 0.5, p.r + 0.5, heir); continue; }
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

  kill(p, killerCol = null, cause = null) {
    if (!this.pieces.has(p.id)) return false;
    if (p.shieldUntil > this.t) { this.ev('shieldhit', p.c + 0.5, p.r + 0.5); return false; }
    if (p.kind === 'K' && this.totem[p.color]) {
      this.totem[p.color] = false; p.shieldUntil = this.t + 6;
      this.ev('totem', p.c + 0.5, p.r + 0.5, p.color);
      return false;
    }
    this.pieces.delete(p.id); if (this.board[p.r * this.N + p.c] === p) this.board[p.r * this.N + p.c] = null;
    this.ev('kill', p.c + 0.5, p.r + 0.5, p.color, p.kind);
    if (cause === 'car' && this.stats[p.color]) this.stats[p.color].carDeaths++;
    if (p.kind !== 'K') {
      this.grave[p.ctl].push({ gid: this.nextGraveId++, kind: p.kind, at: Math.round(this.t) });
      if (this.grave[p.ctl].length > 30) this.grave[p.ctl].shift();
      if (this.hasUpg(p.ctl, 'necro_2') && p.kind !== 'P' && Math.random() < 0.4) this.grantCard(p.ctl, 'resurrect');
    }
    if (killerCol && killerCol !== p.ctl && this.foe(killerCol, p.color) && p.kind !== 'K') {
      this.addSouls(killerCol, p, 0, cause);
    }
    if (p.kind === 'K') this.eliminate(p.color, 'king');
    return true;
  }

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
    const wasBerserk = !!p.berserk, kind0 = p.kind, me = p.ctl;
    this.board[fr * this.N + fc] = null;
    if (victim && !this.kill(victim, me)) {
      this.board[fr * this.N + fc] = p;
      return false;
    }
    p.r = r; p.c = c; this.board[r * this.N + c] = p; p.moved = true;
    if (wasBerserk) p.berserk = false;
    this.ev('move', fr + 0.5, fc + 0.5, r + 0.5, c + 0.5, victim ? 1 : 0);
    if (victim && p.kind !== 'K') {
      p.kills = (p.kills || 0) + 1;
      const bp = this.bestPiece[me];
      if (!bp || p.kills > bp.kills) this.bestPiece[me] = { kind: p.kind, kills: p.kills };
      if (p.kills === 3) { p.shieldUntil = Math.max(p.shieldUntil || 0, this.t + 10); this.ev('veteran', c + 0.5, r + 0.5, me, p.kind); }
      if (p.kills >= 4 || wasBerserk) { this.souls[me] += 1; if (this.stats[me]) this.stats[me].soulsEarned += 1; }
    }
    if (rt && this.alive[me]) {
      this.ev('rate', c + 0.5, r + 0.5, me, rt.code, rt.fr, rt.fc, r, c, rt.kind, rt.cap);
      if (rt.code === 'brilliant' || rt.code === 'great' || rt.code === 'best') this.streak[me]++; else if (rt.code !== 'good') this.streak[me] = 0;
      if (this.streak[me] >= 3) { this.streak[me] = 0; const k = [...this.pieces.values()].find((q) => q.kind === 'K' && q.color === me); if (k) { k.shieldUntil = this.t + 9; this.ev('streak', k.c + 0.5, k.r + 0.5, me); } }
    }
    if (kind0 === 'P' && this.alive[me] && !this.over) {
      if (!this.evCard[me] && Math.random() < this.evDropChance()) {
        this.grantEventCard(me);
      }
      const forced = this.pity[me] >= 2;
      if (forced || Math.random() < this.pawnCardChance(me)) {
        if (this.grantCard(me)) this.pity[me] = 0;
        else this.pity[me] = Math.min(2, this.pity[me] + 1);
      } else this.pity[me] = Math.min(2, this.pity[me] + 1);
    }
    if (victim && !this.over && this.alive[me] && this.hasUpg(me, 'blood_3') && Math.random() < 0.5) this.grantCard(me);
    if (p.kind === 'P') {
      const [fr2, fc2] = this.FWD[p.color];
      if ((r - p.sr) * fr2 + (c - p.sc) * fc2 >= 8) { p.kind = 'Q'; this.ev('upgrade', c + 0.5, r + 0.5, p.color); }
    }
    const k = r * this.N + c;
    if (this.mines.has(k)) {
      const mo = this.mineOwners.get(k) || null;
      this.mines.delete(k); this.mineOwners.delete(k);
      this.ev('boom', c + 0.5, r + 0.5);
      if (p.kind !== 'K') this.kill(p, mo, 'bomb');
    }
    if (this.stars.has(k)) { this.stars.delete(k); this.bonus = true; this.ev('star', c + 0.5, r + 0.5, p.color); }
    if (wasBerserk && !this.over && this.pieces.has(p.id)) this.kill(p);
    return true;
  }

  advance(from) {
    const i = this.order.indexOf(from);
    for (let s = 1; s <= 4; s++) { const nx = this.order[(i + s) % 4]; if (this.alive[nx]) { this.turn = nx; break; } }
    this.spellsUsed[this.turn] = 0;
    this.deadline = this.t + this.turnTime;
    if (this.isBot(this.turn)) this.nextBot = this.t + 0.7 + Math.random() * 0.8;
  }
  afterMove(col) {
    this.moveCount++; this.timeouts[col] = 0;
    if (this.over) return;
    if (this.bonus && this.alive[col]) {
      this.bonus = false; this.turn = col; this.spellsUsed[col] = 0; this.deadline = this.t + this.turnTime;
      this.ev('bonus', col); if (this.isBot(col)) this.nextBot = this.t + 0.9; return;
    }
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

  // ---- заклинания и прокачка в 4p / 2×2
  castSpell(col, cardId, to) {
    if (this.over || this.turn !== col || !this.alive[col] || this.empUntil[col] > this.t) return false;
    if (this.spellsUsed[col] >= this.maxSpellsPerTurn(col)) return false;
    const idx = this.hands[col].findIndex((c) => c.id === Number(cardId));
    if (idx < 0) return false;
    const card = this.hands[col][idx];
    let tr = -1, tc = -1;
    if (card.target !== 'instant') {
      if (!Array.isArray(to)) return false;
      [tr, tc] = to.map(Number);
      if (!Number.isInteger(tr) || !Number.isInteger(tc) || !this.valid(tr, tc)) return false;
    }
    const k = tr >= 0 ? tr * this.N + tc : -1;
    const tgt = tr >= 0 ? this.at(tr, tc) : null;
    const foes = this.aliveList().filter((x) => this.foe(x, col));

    if (['meteor', 'bolt', 'freeze', 'tornado'].includes(card.type) && (!tgt || !this.foe(tgt.color, col) || tgt.kind === 'K')) return false;
    if (card.type === 'defect' && (!tgt || !this.foe(tgt.color, col) || tgt.kind === 'K' || tgt.kind === 'Q')) return false;

    if (tgt && OFFENSIVE4.has(card.type) && this.foe(tgt.color, col) && this.reflect[tgt.ctl]) {
      const def = tgt.ctl;
      this.reflect[def] = false;
      this.ev('reflect', def, card.type);
      this.hands[col].splice(idx, 1);
      this.spellsUsed[col]++;
      if (this.stats[col]) this.stats[col].spellsCast++;
      const myNk = [...this.pieces.values()].filter((q) => q.ctl === col && q.kind !== 'K');
      if (myNk.length) {
        const vic = pick(myNk);
        this.strikes.push({ type: 'bolt', r: vic.r, c: vic.c, left: 0.55, total: 0.55, rad: 0, owner: def });
        this.ev('warn', vic.c + 0.5, vic.r + 0.5, 'bolt');
      }
      return true;
    }

    if (card.type === 'meteor') {
      this.strikes.push({ type: 'meteor', r: tr, c: tc, left: 1.1, total: 1.1, rad: this.hasUpg(col, 'blood_2') ? 1 : 0, owner: col });
      this.ev('warn', tc + 0.5, tr + 0.5, 'meteor');
    } else if (card.type === 'bolt') {
      this.strikes.push({ type: 'bolt', r: tr, c: tc, left: 0.55, total: 0.55, rad: 0, owner: col });
      this.ev('warn', tc + 0.5, tr + 0.5, 'bolt');
    } else if (card.type === 'freeze') {
      tgt.frozenUntil = Math.max(tgt.frozenUntil || 0, this.t + (this.hasUpg(col, 'guard_2') ? 15 : 10));
      this.ev('freeze', tc + 0.5, tr + 0.5);
    } else if (card.type === 'shield') {
      if (!tgt || this.foe(tgt.color, col)) return false;
      tgt.shieldUntil = Math.max(tgt.shieldUntil || 0, this.t + (this.hasUpg(col, 'guard_1') ? 18 : 10));
      this.ev('shield', tc + 0.5, tr + 0.5);
    } else if (card.type === 'mine') {
      if (tgt || this.mines.has(k) || this.stars.has(k)) return false;
      this.mines.add(k); this.mineOwners.set(k, col);
      this.ev('minespawn', tc + 0.5, tr + 0.5);
    } else if (card.type === 'evolve') {
      const nextMap = { P: ['N', 'B', 'R'], N: ['R', 'Q'], B: ['R', 'Q'], R: ['Q'] };
      if (!tgt || tgt.ctl !== col || !nextMap[tgt.kind]) return false;
      tgt.kind = pick(nextMap[tgt.kind]);
      this.ev('evolve', tc + 0.5, tr + 0.5, col, tgt.kind);
    } else if (card.type === 'paradrop') {
      if (tgt || this.mines.has(k) || this.stars.has(k) || !this.home(col, tr, tc)) return false;
      const kind = this.hasUpg(col, 'guard_2') && Math.random() < 0.4 ? 'N' : 'P';
      const q = this.add(col, kind, tr, tc); if (kind === 'P') { q.sr = tr; q.sc = tc; }
      this.ev('paradrop', tc + 0.5, tr + 0.5, col, kind);
    } else if (card.type === 'defect') {
      tgt.color = col; tgt.ctl = col;
      this.ev('defect', tc + 0.5, tr + 0.5, col);
    } else if (card.type === 'portal') {
      const all = [...this.pieces.values()].filter((q) => q.kind !== 'K');
      if (all.length < 2) return false;
      const a = pick(all); let b = pick(all); while (b === a) b = pick(all);
      const [ar, ac] = [a.r, a.c];
      this.board[a.r * this.N + a.c] = b; this.board[b.r * this.N + b.c] = a;
      a.r = b.r; a.c = b.c; b.r = ar; b.c = ac;
      this.ev('portal', a.c + 0.5, a.r + 0.5, b.c + 0.5, b.r + 0.5);
    } else if (card.type === 'timewarp') {
      if (this.bonus) return false;
      this.bonus = true;
      this.deadline = Math.max(this.deadline, this.t + 5);
      this.ev('bonusready', col);
    } else if (card.type === 'resurrect') {
      if (!this.reviveSquareOk(col, tr, tc)) return false;
      this.revivePiece(col, this.strongestInGrave(col), tr, tc);
    } else if (card.type === 'car') {
      const d = tc >= this.N / 2 ? -1 : 1;
      this.cars.push({ x: d > 0 ? -0.9 : this.N + 0.9, row: tr, d, owner: col });
      this.ev('car', tr);
    } else if (card.type === 'bomb') {
      if (tgt || this.mines.has(k) || this.stars.has(k)) return false;
      this.bombs.push({ r: tr, c: tc, left: 2.0, owner: col });
      this.ev('minespawn', tc + 0.5, tr + 0.5);
    } else if (card.type === 'tornado') {
      const near = [...this.pieces.values()].filter((q) => this.foe(q.color, col) && q.kind !== 'K' && Math.max(Math.abs(q.r - tr), Math.abs(q.c - tc)) <= 1);
      this.ev('tornado', tc + 0.5, tr + 0.5);
      for (const q of near) {
        const spots = this.empty().filter(([r, c]) => Math.max(Math.abs(r - tr), Math.abs(c - tc)) <= 3);
        if (!spots.length) break;
        const [nr, nc] = pick(spots);
        this.board[q.r * this.N + q.c] = null; q.r = nr; q.c = nc; this.board[nr * this.N + nc] = q;
      }
    } else if (card.type === 'swap') {
      if (!tgt || tgt.ctl !== col || tgt.kind === 'K') return false;
      const king = [...this.pieces.values()].find((q) => q.kind === 'K' && q.color === col);
      if (!king) return false;
      const kr = king.r, kc = king.c;
      this.board[kr * this.N + kc] = tgt; this.board[tr * this.N + tc] = king;
      king.r = tr; king.c = tc; tgt.r = kr; tgt.c = kc;
      this.ev('swap', kc + 0.5, kr + 0.5, tc + 0.5, tr + 0.5);
    } else if (card.type === 'clone') {
      if (!tgt || tgt.ctl !== col || tgt.kind === 'K' || tgt.kind === 'Q') return false;
      const adj = this.empty().filter(([r, c]) => Math.max(Math.abs(r - tr), Math.abs(c - tc)) === 1);
      const pool = adj.length ? adj : this.empty().filter(([r, c]) => this.home(col, r, c));
      if (!pool.length) return false;
      const [cr, cc] = pick(pool);
      const q = this.add(col, tgt.kind, cr, cc); if (tgt.kind === 'P') { q.sr = cr; q.sc = cc; }
      this.ev('clone', cc + 0.5, cr + 0.5, col, tgt.kind);
    } else if (card.type === 'pickpocket') {
      const evHolders = foes.filter((f) => this.evCard[f]);
      if (evHolders.length && !this.evCard[col] && (!foes.some((f) => this.hands[f].length) || Math.random() < 0.35)) {
        const vic = pick(evHolders), st = this.evCard[vic]; this.evCard[vic] = null; this.evCard[col] = st;
        this.ev('evsteal', col, vic, st.type);
      } else {
        const holders = foes.filter((f) => this.hands[f].length > 0);
        if (holders.length) {
          const vic = pick(holders), ri = Math.floor(Math.random() * this.hands[vic].length);
          const st = this.hands[vic].splice(ri, 1)[0]; this.hands[col].push(st);
          this.ev('steal', col, vic, st.type);
        } else { this.souls[col] += 2; this.ev('steal', col, null, ''); }
      }
    } else if (card.type === 'reflect') {
      this.reflect[col] = true;
      this.ev('reflectset', col);
    } else if (card.type === 'tax') {
      if (!foes.length) return false;
      const vic = foes.slice().sort((a, b) => this.souls[b] - this.souls[a])[0];
      const take = Math.min(this.souls[vic], 2 + Math.floor(Math.random() * 3));
      this.souls[vic] -= take;
      const gain = Math.max(1, take);
      this.souls[col] += gain;
      if (this.stats[col]) this.stats[col].soulsEarned += gain;
      this.ev('tax', col, vic, gain);
    } else if (card.type === 'berserk') {
      if (!tgt || tgt.ctl !== col || tgt.kind === 'K') return false;
      tgt.berserk = true;
      this.ev('berserk', tc + 0.5, tr + 0.5, col);
    } else if (card.type === 'emp') {
      for (const f of foes) {
        this.empUntil[f] = this.t + 10; this.totem[f] = false; this.reflect[f] = false;
      }
      for (const q of this.pieces.values()) {
        if (this.foe(q.color, col)) q.shieldUntil = 0;
        if (q.frozenUntil > this.t) q.frozenUntil = 0;
      }
      this.ev('emp', col);
    } else if (card.type === 'mythic_armageddon') {
      const en = [...this.pieces.values()].filter((q) => this.foe(q.color, col) && q.kind !== 'K');
      if (!en.length) return false;
      const list = en.slice().sort(() => Math.random() - 0.5).slice(0, 5);
      this.ev('armageddon', col);
      list.forEach((f, i) => {
        const delay = 0.7 + i * 0.35;
        this.strikes.push({ type: 'meteor', r: f.r, c: f.c, left: delay, total: delay, rad: 0, owner: col });
        this.ev('warn', f.c + 0.5, f.r + 0.5, 'meteor');
      });
    } else if (card.type === 'mythic_zero') {
      const en = [...this.pieces.values()].filter((q) => this.foe(q.color, col) && q.kind !== 'K');
      if (!en.length) return false;
      const list = en.slice().sort(() => Math.random() - 0.5).slice(0, Math.min(8, Math.ceil(en.length / 2)));
      for (const f of list) { f.frozenUntil = Math.max(f.frozenUntil || 0, this.t + 15); this.ev('freeze', f.c + 0.5, f.r + 0.5); }
    } else if (card.type === 'mythic_throne') {
      for (let i = 0; i < 2; i++) {
        const pool = this.empty().filter(([r, c]) => this.home(col, r, c));
        const spots = pool.length ? pool : this.empty();
        if (!spots.length) break;
        const [rr, cc] = pick(spots);
        this.revivePiece(col, this.strongestInGrave(col), rr, cc, 10);
      }
      this.ev('throne', col);
    } else return false;

    this.hands[col].splice(idx, 1);
    this.spellsUsed[col]++;
    if (this.stats[col]) this.stats[col].spellsCast++;
    return true;
  }

  buyUpgrade(col, nodeId) {
    if (this.over || !this.alive[col]) return false;
    const node = TREE_NODES4[nodeId];
    if (!node || this.upg[col].has(nodeId)) return false;
    if (node.req && !this.upg[col].has(node.req)) return false;
    if (this.souls[col] < node.cost) return false;
    this.souls[col] -= node.cost;
    this.upg[col].add(nodeId);
    if (nodeId === 'guard_1') {
      const king = [...this.pieces.values()].find((q) => q.kind === 'K' && q.color === col);
      if (king) { king.shieldUntil = Math.max(king.shieldUntil || 0, this.t + 8); this.ev('shield', king.c + 0.5, king.r + 0.5); }
    } else if (nodeId === 'magic_3') {
      this.grantCard(col);
    } else if (nodeId === 'guard_3') {
      this.totem[col] = true;
      const pool = this.empty().filter(([r, c]) => this.home(col, r, c));
      if (pool.length) { const [r, c] = pick(pool); this.add(col, 'N', r, c); this.ev('paradrop', c + 0.5, r + 0.5, col, 'N'); }
    } else if (nodeId === 'necro_3') {
      const pool = this.empty().filter(([r, c]) => this.reviveSquareOk(col, r, c));
      if (pool.length) {
        const [r, c] = pick(pool), best = this.strongestInGrave(col);
        if (best) this.revivePiece(col, best, r, c);
        else { this.add(col, 'R', r, c, { revived: true }); this.ev('revive', c + 0.5, r + 0.5, col, 'R'); }
      }
    }
    this.ev('upg', col, nodeId);
    return true;
  }

  botBuyAndSpell(col) {
    for (const [id, n] of Object.entries(TREE_NODES4)) {
      if (!this.upg[col].has(id) && (!n.req || this.upg[col].has(n.req)) && this.souls[col] >= n.cost && Math.random() < 0.55) {
        this.buyUpgrade(col, id); break;
      }
    }
    const bestG = this.strongestInGrave(col);
    if (bestG && ['Q', 'R', 'B', 'N'].includes(bestG.kind) && this.souls[col] >= this.reviveCost(col, bestG.kind) && Math.random() < 0.35) {
      const spots = this.empty().filter(([r, c]) => this.reviveSquareOk(col, r, c));
      if (spots.length) this.reviveFromGrave(col, bestG.gid, pick(spots));
    }
    if (this.evCard[col] && this.empUntil[col] <= this.t && this.souls[col] >= this.evCard[col].cost && Math.random() < 0.35) {
      const ec = this.evCard[col], foes0 = [...this.pieces.values()].filter((q) => this.foe(q.color, col) && q.kind !== 'K');
      let arg = null;
      if (ec.type === 'ev_gravity') arg = pick(['up', 'down', 'left', 'right']);
      else if (ec.type === 'ev_air' && foes0.length) arg = [foes0[0].r, 0];
      else if (ec.type === 'ev_ufo' && foes0.length) arg = [foes0[0].r, foes0[0].c];
      if (ec.target === 'instant' || arg) this.castEventCard(col, arg);
    }
    if (this.empUntil[col] > this.t || this.spellsUsed[col] >= this.maxSpellsPerTurn(col) || !this.hands[col].length || Math.random() > 0.45) return;
    const foes = [...this.pieces.values()].filter((q) => this.foe(q.color, col) && q.kind !== 'K').sort((a, b) => (VAL[b.kind] || 0) - (VAL[a.kind] || 0));
    const allies = [...this.pieces.values()].filter((q) => q.ctl === col);
    for (const c of this.hands[col].slice()) {
      let to = null;
      if (['meteor', 'bolt', 'freeze', 'tornado'].includes(c.type) && foes.length) to = [foes[0].r, foes[0].c];
      else if (c.type === 'defect') { const l = foes.filter((q) => q.kind !== 'Q'); if (l.length) to = [l[0].r, l[0].c]; }
      else if (c.type === 'shield') { const k = allies.find((q) => q.kind === 'K'); if (k) to = [k.r, k.c]; }
      else if (c.type === 'evolve' || c.type === 'clone' || c.type === 'berserk') { const l = allies.filter((q) => q.kind !== 'K' && q.kind !== 'Q'); if (l.length) { const q = pick(l); to = [q.r, q.c]; } }
      else if (c.type === 'resurrect' && this.grave[col].length) { const s = this.empty().filter(([r, cc]) => this.reviveSquareOk(col, r, cc)); if (s.length) to = pick(s); }
      else if (c.type === 'car' && foes.length) to = [foes[0].r, 0];
      else if (c.type === 'mine' || c.type === 'bomb') { const s = this.empty(); if (s.length) to = pick(s); }
      else if (c.type === 'timewarp' && this.bonus) continue;
      else if (c.type === 'reflect' && this.reflect[col]) continue;
      if (c.target === 'instant' || to) { if (this.castSpell(col, c.id, to)) return; }
    }
  }

  threatened(p, r, c) {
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
  nextOf(col) { const i = this.order.indexOf(col); for (let s = 1; s <= 4; s++) { const nx = this.order[(i + s) % 4]; if (this.alive[nx]) return nx; } return col; }
  evalFor(me) {
    let s = 0; const eks = [];
    for (const q of this.pieces.values()) if (q.kind === 'K' && this.foe(q.ctl, me)) eks.push(q);
    for (const q of this.pieces.values()) {
      let v = q.kind === 'K' ? 300 : VAL[q.kind];
      const friendly = !this.foe(q.ctl, me);
      if (q.kind === 'P') v += 0.05 * Math.abs(q.r - q.sr + q.c - q.sc);
      else if (friendly && q.kind !== 'K' && eks.length) { let d = 99; for (const k of eks) d = Math.min(d, Math.abs(k.r - q.r) + Math.abs(k.c - q.c)); v += (20 - d) * 0.02; }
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
    const me = this.turn;
    this.botBuyAndSpell(me);
    if (this.over) return;
    const lv = this.levels[this.idx(me)], list = [];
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
        sc += Math.random() * noise;
        scored.push({ m, sc });
        if (sc > bs) { bs = sc; best = m; }
      }
      if (lv >= 4) {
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

  empty() {
    const out = [];
    for (let r = 0; r < this.N; r++) for (let c = 0; c < this.N; c++) if (this.valid(r, c) && !this.at(r, c) && !this.mines.has(r * this.N + c) && !this.stars.has(r * this.N + c)) out.push([r, c]);
    return out;
  }
  nonKings() { return [...this.pieces.values()].filter((q) => q.kind !== 'K'); }
  spawn() {
    const crowd = this.nonKings().length, free = this.empty();
    let kind = pick(['shield', 'shield', 'freeze', 'freeze', 'evolve', 'evolve', 'mine', 'mine', 'star', 'star', 'party', 'paradrop', 'paradrop', 'timewarp', 'ufo', 'defect', 'portal', 'car']);
    if (this.t >= this.nextEpic && crowd >= 26 && Math.random() < 0.6) {
      kind = 'normandy';
      this.nextEpic = this.t + (this.mut.turbo ? 40 : 100) + Math.random() * 50;
      this.nextHeavy = Math.max(this.nextHeavy, this.t + (this.mut.turbo ? 12 : 22));
    } else if (this.t >= this.nextHeavy && crowd >= 20 && Math.random() < 0.6) {
      kind = pick(['bolt', 'bolt', 'meteor']);
      this.nextHeavy = this.t + (this.mut.turbo ? 14 : 28) + Math.random() * 14;
    }
    const nk = this.nonKings();
    if (kind === 'shield') { const ts = [...this.pieces.values()].filter((q) => !(q.shieldUntil > this.t)); if (ts.length) { const q = pick(ts); q.shieldUntil = this.t + 10; this.ev('shield', q.c + 0.5, q.r + 0.5); } }
    else if (kind === 'freeze') { const ts = nk.filter((q) => !(q.frozenUntil > this.t)); if (ts.length) { const q = pick(ts); q.frozenUntil = this.t + 9; this.ev('freeze', q.c + 0.5, q.r + 0.5); } }
    else if (kind === 'evolve' && nk.length) { const q = pick(nk), to = pick(['N', 'B', 'R', 'Q'].filter((x) => x !== q.kind)); q.kind = to; this.ev('evolve', q.c + 0.5, q.r + 0.5, q.color, to); }
    else if (kind === 'mine' && free.length && this.mines.size < 5) { const [r, c] = pick(free); this.mines.add(r * this.N + c); this.ev('minespawn', c + 0.5, r + 0.5); }
    else if (kind === 'star' && free.length && this.stars.size < 1) { const zone = free.filter(([r, c]) => Math.abs(this.cen[0] - r) < this.box[0] && Math.abs(this.cen[1] - c) < this.box[1]); const [r, c] = pick(zone.length ? zone : free); this.stars.add(r * this.N + c); this.ev('starspawn', c + 0.5, r + 0.5); }
    else if (kind === 'party') this.ev('party');
    else if (kind === 'car' && this.cars.length < 1) {
      const r = this.layout === 'field' ? 3 + Math.floor(Math.random() * 10) : Math.floor(Math.random() * this.N);
      const d = pick([-1, 1]);
      this.cars.push({ x: d > 0 ? -0.9 : this.N + 0.9, row: r, d });
      this.ev('car', r);
    } else if (kind === 'timewarp') { this.advance(this.turn); this.ev('timewarp', this.turn); }
    else if (kind === 'ufo' && nk.length && free.length) { const q = pick(nk), [r, c] = pick(free), fr = q.r, fc = q.c; this.board[fr * this.N + fc] = null; q.r = r; q.c = c; this.board[r * this.N + c] = q; this.ev('ufo', fc + 0.5, fr + 0.5, c + 0.5, r + 0.5); }
    else if (kind === 'defect' && nk.length) { const q = pick(nk.filter((x) => x.kind !== 'P')) || null; if (q) { const others = this.aliveList().filter((x) => x !== q.color && this.foe(x, q.color)); if (!others.length) return; q.color = pick(others); q.ctl = q.color; this.ev('defect', q.c + 0.5, q.r + 0.5, q.color); } }
    else if (kind === 'portal' && this.pieces.size >= 2) { const all = [...this.pieces.values()], a = pick(all); let b = pick(all); while (b === a) b = pick(all); const [ar, ac] = [a.r, a.c]; this.board[a.r * this.N + a.c] = b; this.board[b.r * this.N + b.c] = a; a.r = b.r; a.c = b.c; b.r = ar; b.c = ac; this.ev('portal', a.c + 0.5, a.r + 0.5, b.c + 0.5, b.r + 0.5); }
    else if (kind === 'paradrop') this.drop(1);
    else if (kind === 'bolt' && nk.length) { const t = pick(nk); this.strikes.push({ type: 'bolt', r: t.r, c: t.c, left: 0.8, total: 0.8, rad: 0 }); this.ev('warn', t.c + 0.5, t.r + 0.5, 'bolt'); }
    else if (kind === 'meteor') { let r, c; do { r = Math.floor(Math.random() * this.N); c = Math.floor(Math.random() * this.N); } while (!this.valid(r, c)); this.strikes.push({ type: 'meteor', r, c, left: 2, total: 2, rad: 0 }); this.ev('warn', c + 0.5, r + 0.5, 'meteor'); }
    else if (kind === 'normandy') {
      this.ev('normandy');
      for (let i = 0; i < 6; i++) {
        const t = nk.length ? pick(nk) : null; let r, c;
        if (t && Math.random() < 0.5) { r = t.r; c = t.c; } else do { r = Math.floor(Math.random() * this.N); c = Math.floor(Math.random() * this.N); } while (!this.valid(r, c));
        const d = 1.1 + i * 0.45; this.strikes.push({ type: 'air', r, c, left: d, total: d, rad: 0 }); this.ev('shellwarn', c + 0.5, r + 0.5, i);
      }
      this.later.push({ at: this.t + 4.2, fn: () => this.drop(2, true) });
    }
  }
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
    if (this.gravWarn) {
      this.gravWarn.left -= dt;
      if (this.gravWarn.left <= 0) { const dir = this.gravWarn.dir; this.gravWarn = null; this.triggerGravity(dir); }
    }
    for (const pl of this.planes) {
      pl.x += pl.d * 7 * dt;
      const cell = Math.floor(pl.x);
      if (this.valid(pl.row, cell) && cell !== pl.last) {
        pl.last = cell;
        if (Math.random() < 0.3) this.strikes.push({ type: 'air', r: pl.row, c: cell, left: 0.75, total: 0.75, rad: 0, owner: pl.owner || null });
      }
    }
    this.planes = this.planes.filter((a) => a.x > -2.5 && a.x < this.N + 2.5);
    if (this.mut.classic && this.t >= this.nextEvent) {
      this.spawn();
      this.nextEvent = this.t + (this.mut.turbo ? 3.2 + Math.random() * 1.5 : 7 + Math.random() * 6);
    }
    for (const car of this.cars) {
      car.x += car.d * 8 * dt;
      for (const p of [...this.pieces.values()]) {
        if (p.kind !== 'K' && (!car.owner || this.foe(p.color, car.owner)) && Math.abs(p.r - car.row) < 0.45 && Math.abs(p.c + 0.5 - car.x) < 0.75) {
          this.kill(p, car.owner || null, 'car');
        }
      }
    }
    this.cars = this.cars.filter((c) => c.x > -2 && c.x < this.N + 2);
    for (const b of this.bombs) {
      b.left -= dt;
      if (b.left <= 0) {
        this.ev('boom', b.c + 0.5, b.r + 0.5);
        for (const p of [...this.pieces.values()]) if (p.kind !== 'K' && (!b.owner || this.foe(p.color, b.owner)) && Math.max(Math.abs(p.r - b.r), Math.abs(p.c - b.c)) <= 1) this.kill(p, b.owner || null, 'bomb');
      }
    }
    this.bombs = this.bombs.filter((b) => b.left > 0);
    for (const k of this.strikes) {
      k.left -= dt; if (k.left > 0) continue;
      const x = k.c + 0.5, y = k.r + 0.5; this.ev(k.type === 'air' ? 'hit' : k.type, x, y);
      const rad = k.rad || 0;
      const dead = [...this.pieces.values()].filter((q) => q.kind !== 'K' && (!k.owner || this.foe(q.color, k.owner)) && Math.max(Math.abs(q.r - k.r), Math.abs(q.c - k.c)) <= rad);
      for (const q of dead) this.kill(q, k.owner || null, 'bomb');
    }
    this.strikes = this.strikes.filter((k) => k.left > 0);
  }
  hasMovesCached(col) { if (this.t < (this._chk || 0)) return true; this._chk = this.t + 1; return this.hasMoves(col); }

  awards(nickByColor) {
    const out = [];
    const pickTop = (field, icon, title, unit) => {
      let best = 0, who = null;
      for (const c of COLORS) { const v = (this.stats[c] && this.stats[c][field]) || 0; if (v > best) { best = v; who = c; } }
      if (best > 0 && who) out.push({ icon, title, who: (nickByColor && nickByColor[who]) || who, detail: `${best} ${unit}` });
    };
    pickTop('bombKills', '💣', 'Подрывник', 'взрывами');
    pickTop('revives', '⚰', 'Некромант года', 'воскр.');
    pickTop('carDeaths', '🚗', 'Жертва болида', 'попад.');
    pickTop('spellsCast', '🃏', 'Карточный шулер', 'карт');
    pickTop('soulsEarned', '🔮', 'Олигарх душ', 'душ');
    pickTop('gifts', '🤝', 'Лучший тиммейт', 'поддерж.');
    pickTop('evCast', '🌪', 'Повелитель хаоса', 'ивент.');
    let mvpCol = null, mvp = null;
    for (const c of COLORS) { const bp = this.bestPiece[c]; if (bp && (!mvp || bp.kills > mvp.kills)) { mvp = bp; mvpCol = c; } }
    if (mvp && mvp.kills >= 2) {
      const pn = { P: 'пешка', N: 'конь', B: 'слон', R: 'ладья', Q: 'ферзь', K: 'король' };
      out.push({ icon: '👑', title: 'Самая кровавая фигура', who: (nickByColor && nickByColor[mvpCol]) || mvpCol, detail: `${pn[mvp.kind] || mvp.kind} (${mvp.kills})` });
    }
    return out.slice(0, 5);
  }

  snapshot() {
    const ev = this.events; this.events = [];
    const upgObj = {}, hcObj = {}, evcObj = {}, rcObj = {}, cmObj = {}, empObj = {};
    for (const c of COLORS) {
      upgObj[c] = [...this.upg[c]];
      hcObj[c] = this.hands[c].length;
      evcObj[c] = this.evCard[c] ? 1 : 0;
      rcObj[c] = this.reviveCostMap(c);
      cmObj[c] = this.t - this.lastKillT[c] <= 12 ? this.combo[c] : 0;
      empObj[c] = Math.max(0, Math.ceil(this.empUntil[c] - this.t));
    }
    return {
      t: 'snap4', teams: this.teams, L: this.layout, n: this.N, turn: this.turn, over: this.over, mc: this.moveCount,
      tl: this.isBot(this.turn) ? null : Math.max(0, Math.round(this.deadline - this.t)),
      alive: COLORS.filter((c) => this.alive[c]),
      p: [...this.pieces.values()].map((p) => [p.id, p.r, p.c, p.color, p.kind, p.ctl, p.revived ? 1 : 0, p.kills || 0, p.berserk ? 1 : 0]),
      m: [...this.mines].map((k) => [Math.floor(k / this.N), k % this.N]),
      y: [...this.stars].map((k) => [Math.floor(k / this.N), k % this.N]),
      c: this.cars.map((c) => [r2(c.x), c.row, c.d]),
      a: this.planes.map((a) => [r2(a.x), a.row, a.d]),
      b: this.bombs.map((b) => [b.r, b.c, r2(b.left)]),
      z: [...this.pieces.values()].filter((q) => q.frozenUntil > this.t).map((q) => [q.r, q.c, r2(q.frozenUntil - this.t)]),
      h: [...this.pieces.values()].filter((q) => q.shieldUntil > this.t).map((q) => [q.r, q.c, r2(q.shieldUntil - this.t)]),
      k: this.strikes.map((k) => [k.type, k.r, k.c, r2(k.left), k.total]),
      souls: this.souls,
      upg: upgObj,
      tot: this.totem,
      rf: this.reflect,
      emp: empObj,
      hc: hcObj,
      evc: evcObj,
      grav: this.gravWarn ? [this.gravWarn.dir, r2(this.gravWarn.left), this.gravWarn.total] : null,
      sp: this.spellsUsed,
      ms: { r: this.maxSpellsPerTurn('r'), b: this.maxSpellsPerTurn('b'), y: this.maxSpellsPerTurn('y'), g: this.maxSpellsPerTurn('g') },
      mh: { r: this.maxHand('r'), b: this.maxHand('b'), y: this.maxHand('y'), g: this.maxHand('g') },
      grave: this.grave,
      rc: rcObj,
      pity: this.pity,
      cm: cmObj,
      mut: this.mut,
      ev,
    };
  }
}
module.exports = { Match4, COLORS, N, valid, rot, TURN_TIME, normMut4 };

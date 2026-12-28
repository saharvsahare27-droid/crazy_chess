'use strict';
// Серверный движок ChessWow v4 (1 на 1): ивенты по редким ивент-картам (+ мутатор классического рандома).
// правила, хаос, 27 обычных + 3 мифические карты, кладбище и воскрешение, крафт,
// кровавая жертва, комбо душ, ветераны, 5 веток прокачки (вкл. Инженерию),
// аномалии (гравитация, блэкаут, бунт пешек, пол — лава), босс Меха-конь, стикеры, мутаторы, ачивки.
const BACK = 'RNBQKBNR';
const TURN_TIME = 30;          // секунд на ход по умолчанию (можно менять в мутаторах)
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
  { type: 'resurrect', w: 3, target: 'empty' },
  { type: 'car', w: 2, target: 'row' },
  { type: 'corgi', w: 2, target: 'row' },
  { type: 'wall', w: 2, target: 'empty' },
  { type: 'bomb', w: 2, target: 'empty' },
  { type: 'tornado', w: 1, target: 'enemy' },
  { type: 'swap', w: 2, target: 'ally' },
  { type: 'clone', w: 1, target: 'ally' },
  { type: 'kingshot', w: 1, target: 'enemy' },
  // v3: карты-подставы, физика и психология
  { type: 'pickpocket', w: 2, target: 'instant' },
  { type: 'reflect', w: 2, target: 'instant' },
  { type: 'trojan', w: 2, target: 'empty' },
  { type: 'tax', w: 2, target: 'instant' },
  { type: 'berserk', w: 2, target: 'ally' },
  { type: 'emp', w: 1, target: 'instant' },
  { type: 'harpoon', w: 2, target: 'enemy' },
  { type: 'kamikaze', w: 2, target: 'enemy' },
];
const MYTHICS = [
  { type: 'mythic_armageddon', target: 'instant', mythic: true },
  { type: 'mythic_zero', target: 'instant', mythic: true },
  { type: 'mythic_throne', target: 'instant', mythic: true },
];
const EVENT_CARDS = [
  { type: 'ev_gravity', w: 2, target: 'dir', cost: 2 },
  { type: 'ev_air', w: 2, target: 'row', cost: 2 },
  { type: 'ev_normandy', w: 2, target: 'instant', cost: 2 },
  { type: 'ev_blackout', w: 2, target: 'instant', cost: 2 },
  { type: 'ev_revolt', w: 2, target: 'instant', cost: 2 },
  { type: 'ev_risen', w: 2, target: 'instant', cost: 2 },
  { type: 'ev_ufo', w: 2, target: 'enemy', cost: 1 },
  { type: 'ev_catapult', w: 2, target: 'empty', cost: 2 },
  { type: 'ev_boss', w: 1, target: 'instant', cost: 2 },
  { type: 'ev_party', w: 2, target: 'instant', cost: 0 },
];
const EV_BY_TYPE = Object.fromEntries(EVENT_CARDS.map((s) => [s.type, s]));
const EV_W = EVENT_CARDS.reduce((s, x) => s + x.w, 0);
function pickEventCard() {
  let r = Math.random() * EV_W;
  for (const sp of EVENT_CARDS) { r -= sp.w; if (r <= 0) return sp; }
  return EVENT_CARDS[0];
}
const EV_CRAFT_CARDS = 2;
const EV_CRAFT_SOULS = 4;
const SPELL_BY_TYPE = Object.fromEntries([...SPELLS, ...MYTHICS].map((s) => [s.type, s]));
const OFFENSIVE_SPELLS = new Set(['meteor', 'bolt', 'freeze', 'defect', 'tornado', 'kingshot', 'emp', 'tax', 'pickpocket', 'harpoon', 'kamikaze']);
const SPELL_W = SPELLS.reduce((s, x) => s + x.w, 0);
function pickSpell() {
  let r = Math.random() * SPELL_W;
  for (const sp of SPELLS) { r -= sp.w; if (r <= 0) return sp; }
  return SPELLS[0];
}
const REVIVE_COST = { P: 2, N: 4, B: 4, R: 6, Q: 10 };
const GRAVE_ORDER = { Q: 5, R: 4, B: 3, N: 3, P: 1 };
const ALLOWED_STICKERS = new Set(['skull', 'clown', 'f', 'fire', 'clap']);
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
  necro_1: { cost: 3, req: null },
  necro_2: { cost: 6, req: 'necro_1' },
  necro_3: { cost: 10, req: 'necro_2' },
  eng_1: { cost: 3, req: null },
  eng_2: { cost: 6, req: 'eng_1' },
  eng_3: { cost: 9, req: 'eng_2' },
};

function normMut(m) {
  const src = m && typeof m === 'object' ? m : {};
  const tt = [20, 30, 45, 60].includes(Number(src.turnTime)) ? Number(src.turnTime) : TURN_TIME;
  return { turbo: !!src.turbo, rich: !!src.rich, draft: !!src.draft, nolimit: !!src.nolimit, classic: !!src.classic, turnTime: tt };
}

class Match {
  constructor(mode, level, mut) {
    this.level = level || 2;
    this.mode = mode;                       // 'pvp' | 'bot'
    this.mut = normMut(mut);
    this.turnTime = this.mut.turnTime;
    this.board = new Array(64).fill(null);
    this.pieces = new Map();
    this.obst = new Map();                  // key -> {type, until, next, owner, elec}
    this.items = new Set();                 // key (молотки)
    this.cars = []; this.corgis = []; this.shots = []; this.guns = []; this.bombs = [];
    this.planes = []; this.strikes = [];
    this.stars = new Set(); this.mines = new Set(); this.bonus = false;
    this.events = [];
    this.nextId = 1;
    this.t = 0;
    this.turn = 'w';
    this.over = false; this.winner = null; this.reason = null;
    const tb = this.mut.turbo;
    this.nextEvent = tb ? 4 : 9;
    this.nextHeavy = tb ? 14 : 32;
    this.nextEpic = tb ? 22 : 48;
    this.later = []; this.streak = { w: 0, b: 0 };
    this.nextMove = 1;
    this.nextPassCheck = 0;
    this.deadline = this.turnTime;
    this.timeouts = { w: 0, b: 0 };
    this.moveCount = 0;
    this.hands = { w: [], b: [] };
    this.evCard = { w: null, b: null };
    this.souls = { w: this.mut.rich ? 10 : 0, b: this.mut.rich ? 10 : 0 };
    this.upg = { w: new Set(), b: new Set() };
    this.totem = { w: false, b: false };
    this.reflect = { w: false, b: false };
    this.empUntil = { w: 0, b: 0 };
    this.spellsUsed = { w: 0, b: 0 };
    this.mineOwners = new Map();
    this.nextCardId = 1;
    this.grave = { w: [], b: [] };
    this.nextGraveId = 1;
    this.pity = { w: 0, b: 0 };
    this.combo = { w: 0, b: 0 };
    this.lastKillT = { w: -99, b: -99 };
    // аномалии и босс
    this.gravWarn = null;
    this.blackoutUntil = 0;
    this.revoltUntil = 0;
    this.lavaRing = 0;
    this.nextLava = tb ? 90 : 240;
    this.lavaTick = 0;
    this.bossSpawned = false;
    this.bossAt = tb ? 28 : 65;
    this.bossNextMove = 0;
    // стикеры и статистика наград
    this.stickerAt = { w: 0, b: 0 };
    this.stats = {
      w: { carKills: 0, carDeaths: 0, bombKills: 0, revives: 0, spellsCast: 0, evCast: 0, soulsEarned: this.souls.w, steals: 0, crafts: 0, sacrifices: 0, bossKills: 0 },
      b: { carKills: 0, carDeaths: 0, bombKills: 0, revives: 0, spellsCast: 0, evCast: 0, soulsEarned: this.souls.b, steals: 0, crafts: 0, sacrifices: 0, bossKills: 0 },
    };
    this.bestPiece = { w: null, b: null };  // {kind, kills}
    for (let c = 0; c < 8; c++) {
      this.add('b', BACK[c], 0, c); this.add('b', 'P', 1, c);
      this.add('w', 'P', 6, c); this.add('w', BACK[c], 7, c);
    }
    if (this.mut.draft) {
      for (const col of ['w', 'b']) {
        for (let i = 0; i < 3; i++) this.grantCard(col, null, true);
      }
    }
  }

  add(color, kind, r, c, extra) {
    const p = Object.assign({ id: this.nextId++, color, kind, r, c, kills: 0 }, extra || null);
    this.pieces.set(p.id, p); this.board[r * 8 + c] = p; return p;
  }
  at(r, c) { return this.board[r * 8 + c]; }
  ev(...a) { this.events.push(a.map((x) => (typeof x === 'number' ? r2(x) : x))); }
  blocked(r, c) { return this.obst.has(r * 8 + c); }
  isLava(r, c) {
    return this.lavaRing > 0 && (r < this.lavaRing || r > 7 - this.lavaRing || c < this.lavaRing || c > 7 - this.lavaRing);
  }

  hasUpg(col, node) { return this.upg[col].has(node); }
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
    if (this.over || this.evCard[col]) return false;
    const sp = (forcedType && EV_BY_TYPE[forcedType]) || pickEventCard();
    this.evCard[col] = { id: this.nextCardId++, type: sp.type, target: sp.target, cost: sp.cost };
    this.ev('evcard', col, sp.type);
    return true;
  }
  craftEventCard(col) {
    if (this.over || this.empUntil[col] > this.t || this.evCard[col]) return false;
    if (this.souls[col] < EV_CRAFT_SOULS) return false;
    const hand = this.hands[col];
    const nonMyth = hand.map((c, i) => ({ c, i })).filter((x) => !x.c.mythic);
    if (nonMyth.length < EV_CRAFT_CARDS && hand.length < EV_CRAFT_CARDS) return false;
    const idxs = (nonMyth.length >= EV_CRAFT_CARDS ? nonMyth.slice(0, EV_CRAFT_CARDS).map((x) => x.i) : [0, 1]).sort((a, b) => b - a);
    for (const i of idxs) hand.splice(i, 1);
    this.souls[col] -= EV_CRAFT_SOULS;
    if (this.stats[col]) this.stats[col].crafts++;
    return this.grantEventCard(col);
  }
  salvageEventCard(col) {
    if (this.over || !this.evCard[col]) return false;
    this.evCard[col] = null;
    this.souls[col] += 3;
    if (this.stats[col]) this.stats[col].soulsEarned += 3;
    this.ev('salvage', col, 3);
    return true;
  }
  castEventCard(col, arg) {
    if (this.over || this.turn !== col || this.empUntil[col] > this.t) return false;
    const card = this.evCard[col];
    if (!card) return false;
    if (this.souls[col] < card.cost) return false;
    const opp = other(col);
    let tr = -1, tc = -1;
    if (card.type === 'ev_gravity') {
      if (!['up', 'down', 'left', 'right'].includes(arg)) return false;
      if (this.gravWarn) return false;
    } else if (card.type === 'ev_air') {
      if (!Array.isArray(arg)) return false;
      [tr, tc] = arg.map(Number);
      if (!Number.isInteger(tr) || tr < 0 || tr > 7) return false;
      if (this.planes.length >= 2) return false;
    } else if (card.type === 'ev_ufo') {
      if (!Array.isArray(arg)) return false;
      [tr, tc] = arg.map(Number);
      if (!Number.isInteger(tr) || !Number.isInteger(tc) || !inb(tr, tc)) return false;
      const t = this.at(tr, tc);
      if (!t || t.color !== opp || t.kind === 'K' || t.boss) return false;
      if (!this.emptySquares().length) return false;
    } else if (card.type === 'ev_catapult') {
      if (!Array.isArray(arg)) return false;
      [tr, tc] = arg.map(Number);
      if (!Number.isInteger(tr) || !Number.isInteger(tc) || !inb(tr, tc)) return false;
      const k = tr * 8 + tc;
      if (this.at(tr, tc) || this.blocked(tr, tc) || this.isLava(tr, tc) || this.mines.has(k) || this.stars.has(k) || this.items.has(k)) return false;
    } else if (card.type === 'ev_boss') {
      if ([...this.pieces.values()].some((q) => q.boss)) return false;
    } else if (card.type === 'ev_blackout') {
      if (this.blackoutUntil > this.t) return false;
    } else if (card.type === 'ev_revolt') {
      if (this.revoltUntil > this.t) return false;
    } else if (card.type === 'ev_risen') {
      if (!this.grave.w.length && !this.grave.b.length) return false;
    }
    // Отражение перехватывает точечные атакующие ивент-карты (ev_ufo, ev_air)
    if ((card.type === 'ev_ufo' || card.type === 'ev_air') && this.reflect[opp]) {
      this.reflect[opp] = false;
      this.souls[col] -= card.cost;
      this.evCard[col] = null;
      if (this.stats[col]) this.stats[col].evCast++;
      this.ev('reflect', opp, card.type);
      const own = [...this.pieces.values()].filter((q) => q.color === col && q.kind !== 'K' && !q.boss);
      if (own.length) {
        const vic = pick(own);
        this.strikes.push({ type: 'bolt', r: vic.r, c: vic.c, left: 0.55, total: 0.55, rad: 0, owner: opp });
        this.ev('warn', vic.c + 0.5, vic.r + 0.5, 'bolt');
      }
      return true;
    }
    if (card.type === 'ev_gravity') {
      this.gravWarn = { dir: arg, left: 2.0, total: 2.0 };
      this.ev('gravwarn', arg);
    } else if (card.type === 'ev_air') {
      const d = (Number.isInteger(tc) && tc >= 4) ? -1 : 1;
      this.planes.push({ x: d > 0 ? -1.5 : 9.5, row: tr, d, last: null, owner: col });
      this.ev('plane', 0, 0);
    } else if (card.type === 'ev_normandy') {
      this.ev('normandy');
      const foes = [...this.pieces.values()].filter((x) => x.color === opp && x.kind !== 'K' && !x.boss);
      for (let i = 0; i < 4; i++) {
        const t = foes.length ? pick(foes) : null;
        const r = t && Math.random() < 0.7 ? t.r : Math.floor(Math.random() * 8);
        const c = t && r === t.r ? t.c : Math.floor(Math.random() * 8);
        const dl = 1.0 + i * 0.45;
        this.strikes.push({ type: 'air', r, c, left: dl, total: dl, rad: 0, owner: col });
        this.ev('shellwarn', c + 0.5, r + 0.5, i);
      }
      this.later.push({ at: this.t + 3.4, fn: () => this.landing() });
    } else if (card.type === 'ev_blackout') {
      this.blackoutUntil = this.t + 15;
      this.ev('blackout');
    } else if (card.type === 'ev_revolt') {
      this.revoltUntil = this.t + 15;
      for (const q of this.pieces.values()) {
        if (q.kind === 'K' || q.boss) continue;
        q.origKind = q.kind;
        q.kind = q.kind === 'P' ? 'N' : 'P';
      }
      this.ev('revolt');
    } else if (card.type === 'ev_risen') {
      let any = false;
      for (const cc of ['w', 'b']) {
        const entry = this.strongestInGrave(cc);
        if (!entry) continue;
        const spots = this.emptySquares().filter(([r]) => (cc === 'w' ? r >= 4 : r <= 3));
        if (!spots.length) continue;
        const [rr, c2] = pick(spots);
        this.revivePiece(cc, entry, rr, c2, cc === col ? 7 : 0);
        any = true;
      }
      if (!any) return false;
      this.ev('risen');
    } else if (card.type === 'ev_ufo') {
      const t = this.at(tr, tc);
      const spots = this.emptySquares();
      const [nr, nc] = pick(spots);
      this.board[tr * 8 + tc] = null; t.r = nr; t.c = nc; this.board[nr * 8 + nc] = t;
      this.ev('ufo', tc + 0.5, tr + 0.5, nc + 0.5, nr + 0.5);
    } else if (card.type === 'ev_catapult') {
      this.obst.set(tr * 8 + tc, { type: 'cat', until: this.t + 14, next: this.t + 1.5, owner: col });
      this.ev('catapult');
    } else if (card.type === 'ev_boss') {
      this.spawnBoss();
    } else if (card.type === 'ev_party') {
      this.ev('party');
      this.souls[col] += 2;
      if (this.stats[col]) this.stats[col].soulsEarned += 2;
      const free = this.emptySquares();
      if (free.length && this.stars.size < 2) {
        const [sr, sc] = pick(free); this.stars.add(sr * 8 + sc); this.ev('starspawn', sc + 0.5, sr + 0.5);
      }
      const free2 = this.emptySquares();
      if (free2.length && this.items.size < 3) {
        const [hr, hc] = pick(free2); this.items.add(hr * 8 + hc);
      }
    } else {
      return false;
    }
    this.souls[col] -= card.cost;
    this.evCard[col] = null;
    if (this.stats[col]) this.stats[col].evCast++;
    return true;
  }
  trojansView(col) {
    const out = [];
    for (const p of this.pieces.values()) {
      if (p.trojanOwner === col) out.push([p.id, p.r, p.c, Math.max(0, Math.ceil((p.trojanAt || this.t) - this.t))]);
    }
    return out;
  }

  reviveCost(col, kind) {
    const base = REVIVE_COST[kind] || 2;
    return Math.max(1, base - (this.hasUpg(col, 'necro_1') ? 1 : 0));
  }
  reviveCostMap(col) {
    return { P: this.reviveCost(col, 'P'), N: this.reviveCost(col, 'N'), B: this.reviveCost(col, 'B'), R: this.reviveCost(col, 'R'), Q: this.reviveCost(col, 'Q') };
  }
  reviveSquareOk(col, r, c) {
    if (!inb(r, c) || this.at(r, c) || this.blocked(r, c) || this.isLava(r, c)) return false;
    const k = r * 8 + c;
    if (this.mines.has(k) || this.stars.has(k) || this.items.has(k)) return false;
    if (!this.hasUpg(col, 'necro_2') && (col === 'w' ? r < 4 : r > 3)) return false;
    return true;
  }
  strongestInGrave(col) {
    const g = this.grave[col];
    if (!g.length) return null;
    let best = g[0];
    for (const item of g) {
      if ((GRAVE_ORDER[item.kind] || 0) > (GRAVE_ORDER[best.kind] || 0)) best = item;
    }
    return best;
  }
  revivePiece(col, entry, r, c, shieldSec) {
    if (entry) {
      const i = this.grave[col].indexOf(entry);
      if (i >= 0) this.grave[col].splice(i, 1);
    }
    const kind = entry ? entry.kind : 'P';
    const p = this.add(col, kind, r, c, { revived: true });
    const sh = shieldSec || (this.hasUpg(col, 'necro_1') ? 7 : 0);
    if (sh > 0) p.shieldUntil = this.t + sh;
    if (this.stats[col]) this.stats[col].revives++;
    this.ev('revive', c + 0.5, r + 0.5, col, kind);
    return p;
  }

  addSouls(col, victim, extraBonus = 0, reason = null) {
    if (col !== 'w' && col !== 'b') return;
    if (this.t - this.lastKillT[col] <= 12) this.combo[col] = Math.min(9, this.combo[col] + 1);
    else this.combo[col] = 1;
    this.lastKillT[col] = this.t;
    const comboBonus = this.combo[col] >= 3 ? 2 : this.combo[col] === 2 ? 1 : 0;
    const vetMult = (victim.kills >= 3) ? 2 : 1;
    const vetFlat = (victim.kills === 2) ? 2 : 0;
    const base = (VAL[victim.origKind || victim.kind] || 1) * vetMult + vetFlat;
    const gain = base + (this.hasUpg(col, 'blood_1') ? 1 : 0) + comboBonus + extraBonus;
    this.souls[col] += gain;
    if (this.stats[col]) this.stats[col].soulsEarned += gain;
    if (reason === 'car' && this.stats[col]) this.stats[col].carKills++;
    if (reason === 'bomb' && this.stats[col]) this.stats[col].bombKills++;
    this.ev('soul', victim.c + 0.5, victim.r + 0.5, col, gain);
    if (victim.kills >= 3) this.ev('bounty', victim.c + 0.5, victim.r + 0.5, col, gain);
    if (this.combo[col] >= 2) this.ev('combo', col, this.combo[col], comboBonus);
  }

  registerPieceKill(attacker, victim) {
    if (!attacker || (attacker.color !== 'w' && attacker.color !== 'b') || victim.kind === 'K') return;
    attacker.kills = (attacker.kills || 0) + 1;
    const prevBest = this.bestPiece[attacker.color];
    const ak = attacker.origKind || attacker.kind;
    if (!prevBest || attacker.kills > prevBest.kills) {
      this.bestPiece[attacker.color] = { kind: ak, kills: attacker.kills };
    }
    if (attacker.kills === 3) {
      attacker.shieldUntil = Math.max(attacker.shieldUntil || 0, this.t + 10);
      this.ev('veteran', attacker.c + 0.5, attacker.r + 0.5, attacker.color, ak);
    }
  }

  grantCard(col, forcedType = null, quiet = false) {
    if (this.over) return false;
    const sp = (forcedType && SPELL_BY_TYPE[forcedType]) || pickSpell();
    if (!sp.mythic && this.hands[col].length >= this.maxHand(col)) {
      if (!quiet) this.ev('cardfull', col);
      return false;
    }
    this.hands[col].push({ id: this.nextCardId++, type: sp.type, target: sp.target, mythic: !!sp.mythic });
    if (!quiet) this.ev('card', col, sp.type, sp.mythic ? 1 : 0);
    return true;
  }

  grantMythic(col) {
    const sp = pick(MYTHICS);
    this.hands[col].push({ id: this.nextCardId++, type: sp.type, target: sp.target, mythic: true });
    this.ev('mythic', col, sp.type);
    return sp;
  }

  craftMythic(color, cardIds) {
    if (this.over) return false;
    if (this.empUntil[color] > this.t) return false;
    const hand = this.hands[color];
    let pickIdxs = [];
    if (Array.isArray(cardIds) && cardIds.length === 3) {
      const seen = new Set();
      for (const cid of cardIds) {
        const i = hand.findIndex((c) => c.id === Number(cid) && !seen.has(c.id));
        if (i < 0) return false;
        seen.add(hand[i].id); pickIdxs.push(i);
      }
    } else {
      const nonMyth = hand.map((c, i) => ({ c, i })).filter((x) => !x.c.mythic);
      if (nonMyth.length >= 3) pickIdxs = nonMyth.slice(0, 3).map((x) => x.i);
      else if (hand.length >= 3) pickIdxs = [0, 1, 2];
      else return false;
    }
    pickIdxs.sort((a, b) => b - a);
    for (const i of pickIdxs) hand.splice(i, 1);
    if (this.stats[color]) this.stats[color].crafts++;
    this.grantMythic(color);
    return true;
  }

  salvageCard(color, cardId) {
    if (this.over) return false;
    const idx = this.hands[color].findIndex((x) => x.id === Number(cardId));
    if (idx < 0) return false;
    const gain = this.hands[color][idx].mythic ? 3 : 1;
    this.hands[color].splice(idx, 1);
    this.souls[color] += gain;
    if (this.stats[color]) this.stats[color].soulsEarned += gain;
    this.ev('salvage', color, gain);
    return true;
  }

  sacrificePiece(color, pos) {
    if (this.over || !Array.isArray(pos)) return false;
    const [r, c] = pos.map(Number);
    if (!Number.isInteger(r) || !Number.isInteger(c) || !inb(r, c)) return false;
    const p = this.at(r, c);
    if (!p || p.color !== color || p.kind === 'K' || p.boss) return false;
    const realKind = p.origKind || p.kind;
    const gain = (VAL[realKind] || 1) + 1;
    this.pieces.delete(p.id);
    this.board[r * 8 + c] = null;
    this.grave[color].push({ gid: this.nextGraveId++, kind: realKind, at: Math.round(this.t) });
    if (this.grave[color].length > 30) this.grave[color].shift();
    this.souls[color] += gain;
    if (this.stats[color]) { this.stats[color].soulsEarned += gain; this.stats[color].sacrifices++; }
    this.ev('sacrifice', c + 0.5, r + 0.5, color, gain);
    return true;
  }

  reviveFromGrave(color, gid, to) {
    if (this.over || !Array.isArray(to)) return false;
    const [tr, tc] = to.map(Number);
    if (!Number.isInteger(tr) || !Number.isInteger(tc) || !this.reviveSquareOk(color, tr, tc)) return false;
    const entry = this.grave[color].find((x) => x.gid === Number(gid));
    if (!entry) return false;
    const cost = this.reviveCost(color, entry.kind);
    if (this.souls[color] < cost) return false;
    this.souls[color] -= cost;
    this.revivePiece(color, entry, tr, tc);
    return true;
  }

  sendSticker(color, r, c, code) {
    if (!ALLOWED_STICKERS.has(code)) return false;
    if (this.t - this.stickerAt[color] < 0.8) return false;
    const rr = Number(r), cc = Number(c);
    if (!Number.isInteger(rr) || !Number.isInteger(cc) || !inb(rr, cc)) return false;
    this.stickerAt[color] = this.t;
    this.ev('sticker', cc + 0.5, rr + 0.5, code, color);
    return true;
  }

  // ---- правила (без шахов: игра идёт до взятия короля)
  moves(p) {
    const out = [];
    if (p.frozenUntil && p.frozenUntil > this.t) return out;
    const { r, c } = p;
    const hit = (t) => t.color !== p.color && !(t.shieldUntil > this.t) && !(p.boss && t.kind === 'K');
    const ok = (rr, cc) => inb(rr, cc) && !this.isLava(rr, cc) && !this.blocked(rr, cc) && (!this.at(rr, cc) || hit(this.at(rr, cc)));
    const pushUnique = (() => {
      const seen = new Set();
      return (rr, cc) => { const k = rr * 8 + cc; if (!seen.has(k)) { seen.add(k); out.push([rr, cc]); } };
    })();

    if (p.berserk) {
      for (const [dr, dc] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) if (ok(r + dr, c + dc)) pushUnique(r + dr, c + dc);
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        let rr = r + dr, cc = c + dc;
        while (inb(rr, cc) && !this.blocked(rr, cc) && !this.isLava(rr, cc)) {
          const t = this.at(rr, cc);
          if (t) { if (hit(t)) pushUnique(rr, cc); break; }
          pushUnique(rr, cc); rr += dr; cc += dc;
        }
      }
      return out;
    }

    if (p.kind === 'P') {
      const d = p.color === 'w' ? -1 : 1, start = p.color === 'w' ? 6 : 1;
      if (inb(r + d, c) && !this.isLava(r + d, c) && !this.at(r + d, c) && !this.blocked(r + d, c)) {
        out.push([r + d, c]);
        if (r === start && !this.isLava(r + 2 * d, c) && !this.at(r + 2 * d, c) && !this.blocked(r + 2 * d, c)) out.push([r + 2 * d, c]);
      }
      for (const dc of [-1, 1]) {
        const t = inb(r + d, c + dc) && this.at(r + d, c + dc);
        if (t && !this.isLava(r + d, c + dc) && hit(t)) out.push([r + d, c + dc]);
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
        while (inb(rr, cc) && !this.blocked(rr, cc) && !this.isLava(rr, cc)) {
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

  detonateTrojan(p) {
    const owner = p.trojanOwner;
    if (!owner) return;
    p.trojanOwner = null;
    p.color = owner;
    const r = p.r, c = p.c;
    this.ev('trojan', c + 0.5, r + 0.5, owner);
    for (const q of [...this.pieces.values()]) {
      if (q !== p && q.color !== owner && q.kind !== 'K' && Math.max(Math.abs(q.r - r), Math.abs(q.c - c)) <= 1) {
        this.kill(q, owner, 'bomb');
      }
    }
  }

  kill(p, killerColor = null, cause = null) {
    if (!this.pieces.has(p.id)) return false;
    if (p.shieldUntil > this.t) { this.ev('shieldhit', p.c + 0.5, p.r + 0.5); return false; }
    if (p.boss) {
      if (p.hp > 1) {
        p.hp--;
        this.ev('bosshit', p.c + 0.5, p.r + 0.5, p.hp);
        return false;
      }
      this.pieces.delete(p.id);
      if (this.board[p.r * 8 + p.c] === p) this.board[p.r * 8 + p.c] = null;
      this.ev('bossdead', p.c + 0.5, p.r + 0.5, killerColor);
      if (killerColor === 'w' || killerColor === 'b') {
        this.souls[killerColor] += 10;
        if (this.stats[killerColor]) { this.stats[killerColor].soulsEarned += 10; this.stats[killerColor].bossKills++; }
        this.ev('soul', p.c + 0.5, p.r + 0.5, killerColor, 10);
        this.grantMythic(killerColor);
      }
      return true;
    }
    if (p.kind === 'K' && this.totem[p.color]) {
      this.totem[p.color] = false;
      p.shieldUntil = this.t + 6;
      this.ev('totem', p.c + 0.5, p.r + 0.5, p.color);
      return false;
    }
    const trOwner = p.trojanOwner;
    if (trOwner) p.trojanOwner = null;
    const realKind = p.origKind || p.kind;
    this.pieces.delete(p.id);
    if (this.board[p.r * 8 + p.c] === p) this.board[p.r * 8 + p.c] = null;
    this.ev('kill', p.c + 0.5, p.r + 0.5, p.color, p.kind);
    if (cause === 'car' && this.stats[p.color]) this.stats[p.color].carDeaths++;
    if (p.kind !== 'K' && (p.color === 'w' || p.color === 'b')) {
      this.grave[p.color].push({ gid: this.nextGraveId++, kind: realKind, at: Math.round(this.t) });
      if (this.grave[p.color].length > 30) this.grave[p.color].shift();
      if (this.hasUpg(p.color, 'necro_2') && realKind !== 'P' && Math.random() < 0.4) this.grantCard(p.color, 'resurrect');
    }
    if (killerColor && killerColor !== p.color && p.kind !== 'K') {
      this.addSouls(killerColor, p, 0, cause);
    }
    if (trOwner) {
      this.ev('trojan', p.c + 0.5, p.r + 0.5, trOwner);
      for (const q of [...this.pieces.values()]) {
        if (q.color !== trOwner && q.kind !== 'K' && Math.max(Math.abs(q.r - p.r), Math.abs(q.c - p.c)) <= 1) {
          this.kill(q, trOwner, 'bomb');
        }
      }
    }
    if (p.kind === 'K') this.finish(other(p.color), 'king');
    return true;
  }

  apply(p, r, c) {
    const fr = p.r, fc = p.c;
    const victim = this.at(r, c);
    const wasBerserk = !!p.berserk;
    this.board[fr * 8 + fc] = null;
    if (victim && !this.kill(victim, p.color)) {
      this.board[fr * 8 + fc] = p;         // цель спас щит, тотем или броня босса
      return false;
    }
    p.r = r; p.c = c; this.board[r * 8 + c] = p;
    if (wasBerserk) p.berserk = false;
    this.ev('move', fr + 0.5, fc + 0.5, r + 0.5, c + 0.5, victim ? 1 : 0);
    if (victim && !victim.boss && (p.color === 'w' || p.color === 'b')) {
      this.registerPieceKill(p, victim);
      if (p.kills >= 4 || wasBerserk) {
        this.souls[p.color] += 1;
        if (this.stats[p.color]) this.stats[p.color].soulsEarned += 1;
        this.ev('soul', c + 0.5, r + 0.5, p.color, 1);
      }
    }
    if (p.kind === 'P' && (r === 0 || r === 7)) { p.kind = 'Q'; this.ev('upgrade', c + 0.5, r + 0.5, p.color); }
    const k = r * 8 + c;
    if (this.mines.has(k)) {
      const mOwner = this.mineOwners.get(k) || null;
      this.mines.delete(k); this.mineOwners.delete(k);
      this.ev('boom', c + 0.5, r + 0.5);
      if (p.kind !== 'K') this.kill(p, mOwner, 'bomb');
    }
    if (this.stars.has(k)) { this.stars.delete(k); this.bonus = true; this.ev('star', c + 0.5, r + 0.5, p.color); }
    if (this.items.has(k)) {                // молоток бьёт соседа
      this.items.delete(k);
      const vs = [...this.pieces.values()].filter((q) => q.color !== p.color && q.kind !== 'K' && Math.max(Math.abs(q.r - r), Math.abs(q.c - c)) === 1);
      if (vs.length) this.kill(pick(vs), p.color);
    }
    if (victim && !this.over && (p.color === 'w' || p.color === 'b') && this.hasUpg(p.color, 'blood_3') && Math.random() < 0.5) {
      this.grantCard(p.color);
    }
    if (victim && !this.over && (p.color === 'w' || p.color === 'b') && this.hasUpg(p.color, 'necro_3') && Math.random() < 0.3) {
      const adj = this.emptySquares().filter(([er, ec]) => Math.max(Math.abs(er - r), Math.abs(ec - c)) === 1);
      if (adj.length) {
        const [ar, ac] = pick(adj);
        this.add(p.color, 'P', ar, ac, { revived: true });
        this.ev('revive', ac + 0.5, ar + 0.5, p.color, 'P');
      }
    }
    if (wasBerserk && !this.over && this.pieces.has(p.id)) {
      this.ev('berserkend', c + 0.5, r + 0.5, p.color);
      this.kill(p);
    }
    return true;
  }

  attackers(col, r, c) {
    const out = [], saved = this.board[r * 8 + c];
    this.board[r * 8 + c] = { id: -1, color: other(col), kind: 'P', r, c };
    for (const q of this.pieces.values()) if (q.color === col && this.moves(q).some(([mr, mc]) => mr === r && mc === c)) out.push(q);
    this.board[r * 8 + c] = saved;
    return out;
  }

  scoreMove(p, r, c) {
    const me = p.color, fr = p.r, fc = p.c, v = this.board[r * 8 + c];
    const gain = v ? (v.kind === 'K' ? 100 : v.boss ? 12 : VAL[v.kind]) : 0;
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
        const back = t.kind !== 'K' && this.attackers(me, mr, mc).some((x) => x !== t);
        threat = Math.max(threat, tv - (back ? VAL[q.kind] : 0));
      }
    }
    if (v) this.pieces.set(v.id, v);
    this.board[r * 8 + c] = v || null; this.board[fr * 8 + fc] = p; p.r = fr; p.c = fc;
    return gain + promo - Math.max(0, threat);
  }

  applyRated(p, r, c) {
    let best = -99, mine = 0;
    const me = p.color;
    for (const q of [...this.pieces.values()]) if (q.color === me) for (const [mr, mc] of this.moves(q)) {
      const sc = this.scoreMove(q, mr, mc); if (sc > best) best = sc;
      if (q === p && mr === r && mc === c) mine = sc;
    }
    const victim = this.at(r, c), kind0 = p.kind, fr = p.r, fc = p.c;
    const trade = victim && victim.kind !== 'K' && !victim.boss ? VAL[victim.kind] - VAL[p.kind] : -99;
    const moved = this.apply(p, r, c);
    if (this.over) return;
    if (kind0 === 'P' && moved) {
      if (!this.evCard[me] && Math.random() < this.evDropChance()) {
        this.grantEventCard(me);
      }
      const forced = this.pity[me] >= 2;
      if (forced || Math.random() < this.pawnCardChance(me)) {
        if (this.grantCard(me)) this.pity[me] = 0;
        else this.pity[me] = Math.min(2, this.pity[me] + 1);
      } else {
        this.pity[me] = Math.min(2, this.pity[me] + 1);
      }
    }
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
    if (code === 'brilliant' || code === 'great' || code === 'best') this.streak[me]++;
    else if (code !== 'good') this.streak[me] = 0;
    if (this.streak[me] >= 3) {
      this.streak[me] = 0;
      const k = [...this.pieces.values()].find((q) => q.kind === 'K' && q.color === me);
      if (k) { k.shieldUntil = this.t + 9; this.ev('streak', k.c + 0.5, k.r + 0.5, me); }
    }
  }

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
    if (this.bonus && !this.over) {
      this.bonus = false; this.turn = color; this.deadline = this.t + this.turnTime;
      this.spellsUsed[color] = 0;
      this.ev('bonus', color);
      if (this.mode === 'bot' && color === 'b') this.nextMove = this.t + 0.9 + Math.random() * 0.5;
      return;
    }
    this.bonus = false;
    this.turn = other(color);
    this.spellsUsed[this.turn] = 0;
    this.deadline = this.t + this.turnTime;
    if (this.mode === 'bot' && this.turn === 'b') this.nextMove = this.t + (this.level >= 4 ? 0.4 : this.level >= 3 ? 0.5 : 0.9) + Math.random() * 0.7;
  }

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
    {
      const ek = [...this.pieces.values()].find((q) => q.kind === 'K' && q.color !== me && q.color !== 'x');
      if (ek && ek !== v) {
        const fr = p.r, fc = p.c;
        this.board[fr * 8 + fc] = null; this.board[r * 8 + c] = p; p.r = r; p.c = c;
        if (this.moves(p).some(([mr, mc]) => mr === ek.r && mc === ek.c)) sc += 2.2;
        this.board[r * 8 + c] = v || null; this.board[fr * 8 + fc] = p; p.r = fr; p.c = fc;
      }
    }
    if (deep) {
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

  evalMat(me) {
    let s = 0;
    for (const q of this.pieces.values()) {
      if (q.color === 'x') continue;
      const v = q.kind === 'K' ? 1000 : VAL[q.kind] + (q.kind === 'P' ? 0.04 * (q.color === 'w' ? 6 - q.r : q.r - 1) : 0.03 * (3.5 - Math.abs(3.5 - q.r) + 3.5 - Math.abs(3.5 - q.c)));
      s += q.color === me ? v : -v;
    }
    return s;
  }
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
    for (const p of [...this.pieces.values()]) if (p.color === col) for (const [r, c] of this.moves(p)) { const t = this.at(r, c); list.push([p, r, c, t ? (t.kind === 'K' ? 1000 : t.boss ? 12 : VAL[t.kind]) : 0]); }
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
    this.botTryEventCard(this.turn);
    this.botTrySpell(this.turn);
    if (this.over) return;
    const me = this.turn, mine = [];
    for (const p of this.pieces.values()) if (p.color === me) for (const [r, c] of this.moves(p)) mine.push({ p, r, c });
    if (!mine.length) {
      this.bonus = false;
      this.turn = other(this.turn);
      this.spellsUsed[this.turn] = 0;
      this.deadline = this.t + this.turnTime;
      return;
    }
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
      if (lv >= 3) {
        list.sort((a, b) => b.sc - a.sc);
        list = list.slice(0, 8).map((e) => ({ x: e.x, sc: this.botScore(e.x.p, e.x.r, e.x.c, true) + Math.random() * noise }));
      }
      list.sort((a, b) => b.sc - a.sc); m = list[0].x;
      if (lv >= 4) {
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

  autoMove() {
    const mine = [];
    for (const p of this.pieces.values()) if (p.color === this.turn) for (const [r, c] of this.moves(p)) mine.push({ p, r, c });
    if (!mine.length) {
      this.bonus = false;
      this.turn = other(this.turn);
      this.spellsUsed[this.turn] = 0;
      this.deadline = this.t + this.turnTime;
      return;
    }
    const m = pick(mine), color = this.turn, n = this.timeouts[color] + 1;
    this.applyRated(m.p, m.r, m.c);
    this.afterMove(color);
    this.timeouts[color] = n;
  }

  resign(color) { this.finish(other(color), 'resign'); }

  // ---- карты заклинаний (27 обычных + 3 мифических) и дерево прокачки (5 веток)
  castSpell(color, cardId, to) {
    if (this.over || this.turn !== color) return false;
    if (this.empUntil[color] > this.t) return false;
    if (this.spellsUsed[color] >= this.maxSpellsPerTurn(color)) return false;
    const idx = this.hands[color].findIndex((x) => x.id === Number(cardId));
    if (idx < 0) return false;
    const card = this.hands[color][idx];
    const opp = other(color);

    let tr = -1, tc = -1;
    if (card.target !== 'instant') {
      if (!Array.isArray(to)) return false;
      [tr, tc] = to.map(Number);
      if (!Number.isInteger(tr) || !Number.isInteger(tc) || !inb(tr, tc)) return false;
    }
    const k = tr >= 0 ? tr * 8 + tc : -1;
    const tgt = tr >= 0 ? this.at(tr, tc) : null;

    // Предварительная проверка цели, чтобы не тратить Отражение впустую
    if (card.type === 'kamikaze' && (!tgt || tgt.color === color || tgt.kind === 'K' || ![...this.pieces.values()].some((q) => q.color === color && q.kind === 'P'))) return false;
    if (['meteor', 'bolt', 'kingshot'].includes(card.type) && (!tgt || tgt.color === color || tgt.kind === 'K')) return false;
    if (['freeze', 'tornado', 'harpoon'].includes(card.type) && (!tgt || tgt.color !== opp || tgt.kind === 'K' || tgt.boss)) return false;
    if (card.type === 'defect' && (!tgt || tgt.color !== opp || tgt.kind === 'K' || tgt.kind === 'Q' || tgt.boss)) return false;

    // Проверяем секретное Отражение соперника для атакующих карт
    if (OFFENSIVE_SPELLS.has(card.type) && this.reflect[opp]) {
      this.reflect[opp] = false;
      this.ev('reflect', opp, card.type);
      this.hands[color].splice(idx, 1);
      this.spellsUsed[color]++;
      if (this.stats[color]) this.stats[color].spellsCast++;
      if (card.type === 'emp') {
        this.applyEmp(color);
      } else if (card.type === 'tax') {
        this.applyTax(opp, color);
      } else if (card.type === 'pickpocket') {
        this.applyPickpocket(opp, color);
      } else {
        const own = [...this.pieces.values()].filter((q) => q.color === color && q.kind !== 'K');
        if (own.length) {
          const victim = pick(own);
          this.strikes.push({ type: 'bolt', r: victim.r, c: victim.c, left: 0.5, total: 0.5, rad: 0, owner: opp });
          this.ev('warn', victim.c + 0.5, victim.r + 0.5, 'bolt');
        }
      }
      return true;
    }

    if (card.type === 'meteor') {
      const rad = this.hasUpg(color, 'blood_2') ? 1 : 0;
      this.strikes.push({ type: 'meteor', r: tr, c: tc, left: 1.1, total: 1.1, rad, owner: color });
      this.ev('warn', tc + 0.5, tr + 0.5, 'meteor');
    } else if (card.type === 'bolt') {
      this.strikes.push({ type: 'bolt', r: tr, c: tc, left: 0.55, total: 0.55, rad: 0, owner: color });
      this.ev('warn', tc + 0.5, tr + 0.5, 'bolt');
    } else if (card.type === 'freeze') {
      tgt.frozenUntil = Math.max(tgt.frozenUntil || 0, this.t + (this.hasUpg(color, 'guard_2') ? 15 : 10));
      this.ev('freeze', tc + 0.5, tr + 0.5);
    } else if (card.type === 'shield') {
      if (!tgt || tgt.color !== color) return false;
      tgt.shieldUntil = Math.max(tgt.shieldUntil || 0, this.t + (this.hasUpg(color, 'guard_1') ? 18 : 10));
      this.ev('shield', tc + 0.5, tr + 0.5);
    } else if (card.type === 'mine') {
      if (tgt || this.blocked(tr, tc) || this.isLava(tr, tc) || this.mines.has(k) || this.stars.has(k) || this.items.has(k)) return false;
      this.mines.add(k); this.mineOwners.set(k, color);
      this.ev('minespawn', tc + 0.5, tr + 0.5);
    } else if (card.type === 'evolve') {
      const nextMap = { P: ['N', 'B', 'R'], N: ['R', 'Q'], B: ['R', 'Q'], R: ['Q'] };
      if (!tgt || tgt.color !== color || !nextMap[tgt.kind]) return false;
      tgt.kind = pick(nextMap[tgt.kind]);
      this.ev('evolve', tc + 0.5, tr + 0.5, color, tgt.kind);
    } else if (card.type === 'paradrop') {
      if (tgt || this.blocked(tr, tc) || this.isLava(tr, tc) || this.mines.has(k) || this.stars.has(k) || this.items.has(k)) return false;
      if (color === 'w' ? tr < 4 : tr > 3) return false;
      const kind = this.hasUpg(color, 'guard_2') && Math.random() < 0.4 ? 'N' : 'P';
      this.add(color, kind, tr, tc);
      this.ev('paradrop', tc + 0.5, tr + 0.5, color, kind);
    } else if (card.type === 'defect') {
      tgt.color = color;
      this.ev('defect', tc + 0.5, tr + 0.5, color);
    } else if (card.type === 'portal') {
      const pool = [...this.pieces.values()].filter((q) => q.kind !== 'K' && !q.boss);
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
    } else if (card.type === 'resurrect') {
      if (!this.reviveSquareOk(color, tr, tc)) return false;
      const entry = this.strongestInGrave(color);
      this.revivePiece(color, entry, tr, tc);
    } else if (card.type === 'car') {
      const d = tc >= 4 ? -1 : 1;
      this.cars.push({ x: d > 0 ? -0.9 : 8.9, row: tr, d, owner: color });
      this.ev('car', tr);
    } else if (card.type === 'corgi') {
      const d = tc >= 4 ? -1 : 1;
      this.corgis.push({ x: d > 0 ? -0.5 : 8.5, row: tr, d, ph: Math.random() * 6, owner: color });
      this.ev('corgi', tr);
    } else if (card.type === 'wall') {
      if (tgt || this.blocked(tr, tc) || this.isLava(tr, tc) || this.mines.has(k) || this.stars.has(k) || this.items.has(k)) return false;
      const elec = this.hasUpg(color, 'eng_2');
      this.obst.set(k, { type: 'wall', until: this.t + (elec ? 20 : 14), owner: color, elec, next: this.t + 3 });
      this.ev('wall', tc + 0.5, tr + 0.5, elec ? 1 : 0);
    } else if (card.type === 'bomb') {
      if (tgt || this.blocked(tr, tc) || this.isLava(tr, tc) || this.mines.has(k) || this.stars.has(k) || this.items.has(k)) return false;
      this.bombs.push({ r: tr, c: tc, left: 2.0, owner: color });
      this.ev('minespawn', tc + 0.5, tr + 0.5);
    } else if (card.type === 'tornado') {
      const near = [...this.pieces.values()].filter((q) => q.color === opp && q.kind !== 'K' && Math.max(Math.abs(q.r - tr), Math.abs(q.c - tc)) <= 1);
      this.ev('tornado', tc + 0.5, tr + 0.5);
      for (const q of near) {
        const spots = this.emptySquares().filter(([r, c]) => Math.max(Math.abs(r - tr), Math.abs(c - tc)) <= 3);
        if (!spots.length) break;
        const [nr, nc] = pick(spots);
        this.board[q.r * 8 + q.c] = null; q.r = nr; q.c = nc; this.board[nr * 8 + nc] = q;
      }
    } else if (card.type === 'swap') {
      if (!tgt || tgt.color !== color || tgt.kind === 'K') return false;
      const king = [...this.pieces.values()].find((q) => q.kind === 'K' && q.color === color);
      if (!king) return false;
      const kr = king.r, kc = king.c;
      this.board[kr * 8 + kc] = tgt; this.board[tr * 8 + tc] = king;
      king.r = tr; king.c = tc; tgt.r = kr; tgt.c = kc;
      this.ev('swap', kc + 0.5, kr + 0.5, tc + 0.5, tr + 0.5);
    } else if (card.type === 'clone') {
      if (!tgt || tgt.color !== color || tgt.kind === 'K' || tgt.kind === 'Q') return false;
      const adj = this.emptySquares().filter(([r, c]) => Math.max(Math.abs(r - tr), Math.abs(c - tc)) === 1);
      const pool = adj.length ? adj : this.emptySquares().filter(([r]) => (color === 'w' ? r >= 4 : r <= 3));
      const allEmpty = pool.length ? pool : this.emptySquares();
      if (!allEmpty.length) return false;
      allEmpty.sort((a, b) => (Math.abs(a[0] - tr) + Math.abs(a[1] - tc)) - (Math.abs(b[0] - tr) + Math.abs(b[1] - tc)));
      const [cr, cc] = allEmpty[0];
      this.add(color, tgt.kind, cr, cc);
      this.ev('clone', cc + 0.5, cr + 0.5, color, tgt.kind);
    } else if (card.type === 'kingshot') {
      const king = [...this.pieces.values()].find((q) => q.kind === 'K' && q.color === color);
      if (!king) return false;
      this.guns.push({ s: king, t: tgt, age: 0, fired: false, self: false, tx: tgt.c + 0.5, ty: tgt.r + 0.5, owner: color });
      this.ev('kingshot', tc + 0.5, tr + 0.5);
    } else if (card.type === 'pickpocket') {
      this.applyPickpocket(color, opp);
    } else if (card.type === 'reflect') {
      this.reflect[color] = true;
      this.ev('reflectset', color);
    } else if (card.type === 'trojan') {
      if (tgt || this.blocked(tr, tc) || this.isLava(tr, tc) || this.mines.has(k) || this.stars.has(k) || this.items.has(k)) return false;
      if (color === 'w' ? tr > 3 : tr < 4) return false;
      this.add(opp, 'N', tr, tc, { trojanOwner: color, trojanAt: this.t + 16, trojanMove: this.moveCount + 4 });
      this.ev('trojanset', color);
    } else if (card.type === 'tax') {
      this.applyTax(color, opp);
    } else if (card.type === 'berserk') {
      if (!tgt || tgt.color !== color || tgt.kind === 'K') return false;
      tgt.berserk = true;
      this.ev('berserk', tc + 0.5, tr + 0.5, color);
    } else if (card.type === 'emp') {
      this.applyEmp(opp);
    } else if (card.type === 'harpoon') {
      const king = [...this.pieces.values()].find((q) => q.kind === 'K' && q.color === color);
      if (!king) return false;
      const fr = tgt.r, fc = tgt.c;
      const candidates = [];
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        if (this.at(r, c) || this.blocked(r, c) || this.isLava(r, c)) continue;
        const dNow = Math.abs(king.r - fr) + Math.abs(king.c - fc);
        const dNew = Math.abs(king.r - r) + Math.abs(king.c - c);
        if (dNew < dNow) candidates.push([r, c, dNew, this.mines.has(r * 8 + c) ? -10 : 0]);
      }
      if (!candidates.length) return false;
      candidates.sort((a, b) => (a[2] + a[3]) - (b[2] + b[3]));
      const [nr, nc] = candidates[0];
      this.board[fr * 8 + fc] = null;
      tgt.r = nr; tgt.c = nc; this.board[nr * 8 + nc] = tgt;
      this.ev('harpoon', fc + 0.5, fr + 0.5, nc + 0.5, nr + 0.5);
      const nk = nr * 8 + nc;
      if (this.mines.has(nk)) {
        const mOwner = this.mineOwners.get(nk) || color;
        this.mines.delete(nk); this.mineOwners.delete(nk);
        this.ev('boom', nc + 0.5, nr + 0.5);
        this.kill(tgt, mOwner, 'bomb');
      }
    } else if (card.type === 'kamikaze') {
      const pawns = [...this.pieces.values()].filter((q) => q.color === color && q.kind === 'P');
      if (!pawns.length) return false;
      pawns.sort((a, b) => (Math.abs(a.r - tr) + Math.abs(a.c - tc)) - (Math.abs(b.r - tr) + Math.abs(b.c - tc)));
      const drone = pawns[0];
      this.ev('kamikaze', drone.c + 0.5, drone.r + 0.5, tc + 0.5, tr + 0.5, color);
      const dr = drone.r, dc = drone.c;
      this.pieces.delete(drone.id);
      if (this.board[dr * 8 + dc] === drone) this.board[dr * 8 + dc] = null;
      this.grave[color].push({ gid: this.nextGraveId++, kind: drone.origKind || 'P', at: Math.round(this.t) });
      if (this.grave[color].length > 30) this.grave[color].shift();
      this.ev('boom', tc + 0.5, tr + 0.5);
      this.kill(tgt, color, 'bomb');
    } else if (card.type === 'mythic_armageddon') {
      const foes = [...this.pieces.values()].filter((q) => q.color !== color && q.kind !== 'K');
      if (!foes.length) return false;
      const shuffled = foes.slice().sort(() => Math.random() - 0.5).slice(0, 5);
      this.ev('armageddon', color);
      shuffled.forEach((f, i) => {
        const delay = 0.7 + i * 0.35;
        this.strikes.push({ type: 'meteor', r: f.r, c: f.c, left: delay, total: delay, rad: 0, owner: color });
        this.ev('warn', f.c + 0.5, f.r + 0.5, 'meteor');
      });
    } else if (card.type === 'mythic_zero') {
      const foes = [...this.pieces.values()].filter((q) => q.color === opp && q.kind !== 'K' && !q.boss);
      if (!foes.length) return false;
      const n = Math.max(1, Math.min(6, Math.ceil(foes.length / 2)));
      const picked = foes.slice().sort(() => Math.random() - 0.5).slice(0, n);
      for (const f of picked) {
        f.frozenUntil = Math.max(f.frozenUntil || 0, this.t + 15);
        this.ev('freeze', f.c + 0.5, f.r + 0.5);
      }
      this.ev('zero', color, picked.length);
    } else if (card.type === 'mythic_throne') {
      let count = 0;
      for (let i = 0; i < 2; i++) {
        const entry = this.strongestInGrave(color);
        const free = this.emptySquares().filter(([r]) => (color === 'w' ? r >= 4 : r <= 3));
        const pool = free.length ? free : this.emptySquares();
        if (!pool.length) break;
        const [rr, cc] = pick(pool);
        this.revivePiece(color, entry, rr, cc, 10);
        count++;
      }
      if (!count) return false;
      this.ev('throne', color);
    } else {
      return false;
    }

    this.hands[color].splice(idx, 1);
    this.spellsUsed[color]++;
    if (this.stats[color]) this.stats[color].spellsCast++;
    return true;
  }

  applyPickpocket(thief, victim) {
    if (this.evCard[victim] && !this.evCard[thief] && (!this.hands[victim].length || Math.random() < 0.35)) {
      const st = this.evCard[victim]; this.evCard[victim] = null; this.evCard[thief] = st;
      if (this.stats[thief]) this.stats[thief].steals++;
      this.ev('evsteal', thief, victim, st.type);
      return;
    }
    if (this.hands[victim].length) {
      const i = Math.floor(Math.random() * this.hands[victim].length);
      const stolen = this.hands[victim].splice(i, 1)[0];
      this.hands[thief].push(stolen);
      if (this.stats[thief]) this.stats[thief].steals++;
      this.ev('steal', thief, victim, stolen.type);
    } else {
      this.souls[thief] += 2;
      if (this.stats[thief]) this.stats[thief].soulsEarned += 2;
      this.ev('steal', thief, victim, '');
    }
  }
  applyTax(collector, payer) {
    const want = 2 + Math.floor(Math.random() * 3);
    const take = Math.min(this.souls[payer], want);
    this.souls[payer] -= take;
    const gain = Math.max(1, take);
    this.souls[collector] += gain;
    if (this.stats[collector]) { this.stats[collector].soulsEarned += gain; this.stats[collector].steals++; }
    this.ev('tax', collector, payer, gain);
  }
  applyEmp(victim) {
    this.empUntil[victim] = this.t + 10;
    this.totem[victim] = false;
    this.reflect[victim] = false;
    for (const q of this.pieces.values()) {
      if (q.color === victim) q.shieldUntil = 0;
      if (q.frozenUntil > this.t) q.frozenUntil = 0;
    }
    this.ev('emp', victim);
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
    } else if (nodeId === 'necro_3') {
      const spots = this.emptySquares().filter(([r, c]) => this.reviveSquareOk(color, r, c));
      const pool = spots.length ? spots : this.emptySquares();
      if (pool.length) {
        const [r, c] = pick(pool);
        const best = this.strongestInGrave(color);
        if (best) this.revivePiece(color, best, r, c);
        else { this.add(color, 'R', r, c, { revived: true }); this.ev('revive', c + 0.5, r + 0.5, color, 'R'); }
      }
    } else if (nodeId === 'eng_1') {
      const free = this.emptySquares().filter(([r]) => (color === 'w' ? r >= 4 : r <= 3));
      const pool = free.length ? free : this.emptySquares();
      if (pool.length) {
        const [r, c] = pick(pool);
        this.obst.set(r * 8 + c, { type: 'turret', until: this.t + 65, next: this.t + 5, owner: color });
        this.ev('turretspawn', c + 0.5, r + 0.5, color);
      }
    } else if (nodeId === 'eng_2') {
      for (const o of this.obst.values()) {
        if (o.type === 'wall' && o.owner === color) { o.elec = true; o.next = this.t + 2; }
      }
      const free = this.emptySquares().filter(([r]) => r >= 2 && r <= 5);
      const pool = free.length ? free : this.emptySquares();
      if (pool.length) {
        const [r, c] = pick(pool);
        this.obst.set(r * 8 + c, { type: 'wall', until: this.t + 28, owner: color, elec: true, next: this.t + 2 });
        this.ev('wall', c + 0.5, r + 0.5, 1);
      }
    } else if (nodeId === 'eng_3') {
      const free = this.emptySquares().filter(([r]) => r >= 2 && r <= 5);
      const pool = free.length ? free : this.emptySquares();
      if (pool.length) {
        const [r, c] = pick(pool);
        this.obst.set(r * 8 + c, { type: 'turret', until: this.t + 70, next: this.t + 4, owner: color });
        this.ev('turretspawn', c + 0.5, r + 0.5, color);
      }
    }
    this.ev('upg', color, nodeId);
    return true;
  }

  botBuyUpgrade(col) {
    for (const [id, n] of Object.entries(TREE_NODES)) {
      if (!this.upg[col].has(id) && (!n.req || this.upg[col].has(n.req)) && this.souls[col] >= n.cost) {
        if (Math.random() < 0.65) { this.buyUpgrade(col, id); return; }
      }
    }
    const best = this.strongestInGrave(col);
    if (best && ['Q', 'R', 'B', 'N'].includes(best.kind)) {
      const cost = this.reviveCost(col, best.kind);
      if (this.souls[col] >= cost && Math.random() < 0.5) {
        const spots = this.emptySquares().filter(([r, c]) => this.reviveSquareOk(col, r, c));
        if (spots.length) this.reviveFromGrave(col, best.gid, pick(spots));
      }
    }
    const nonMyth = this.hands[col].filter((c) => !c.mythic);
    if (!this.evCard[col] && nonMyth.length >= EV_CRAFT_CARDS && this.souls[col] >= EV_CRAFT_SOULS + 2 && Math.random() < 0.25) {
      this.craftEventCard(col);
    } else if (nonMyth.length >= 3 && Math.random() < 0.35) {
      this.craftMythic(col, nonMyth.slice(0, 3).map((c) => c.id));
    }
  }
  botTryEventCard(col) {
    const card = this.evCard[col];
    if (!card || this.empUntil[col] > this.t || this.souls[col] < card.cost || Math.random() > 0.4) return;
    const opp = other(col);
    let arg = null;
    if (card.type === 'ev_gravity') arg = pick(['up', 'down', 'left', 'right']);
    else if (card.type === 'ev_air') {
      const foes = [...this.pieces.values()].filter((q) => q.color === opp && q.kind !== 'K');
      const best = [0,1,2,3,4,5,6,7].map((r) => ({ r, n: foes.filter((q) => q.r === r).length })).sort((a, b) => b.n - a.n)[0];
      if (best && best.n > 0) arg = [best.r, 0]; else return;
    } else if (card.type === 'ev_ufo') {
      const foes = [...this.pieces.values()].filter((q) => q.color === opp && q.kind !== 'K' && !q.boss).sort((a, b) => (VAL[b.kind] || 0) - (VAL[a.kind] || 0));
      if (foes.length) arg = [foes[0].r, foes[0].c]; else return;
    } else if (card.type === 'ev_catapult') {
      const free = this.emptySquares(); if (free.length) arg = pick(free); else return;
    }
    this.castEventCard(col, arg);
  }

  botTrySpell(col) {
    if (this.empUntil[col] > this.t) return;
    if (this.spellsUsed[col] >= this.maxSpellsPerTurn(col) || !this.hands[col].length || Math.random() > 0.55) return;
    const opp = other(col);
    const enemies = [...this.pieces.values()].filter((q) => q.color !== col && q.kind !== 'K')
      .sort((a, b) => (b.boss ? 20 : (VAL[b.kind] || 0)) - (a.boss ? 20 : (VAL[a.kind] || 0)));
    const allies = [...this.pieces.values()].filter((q) => q.color === col);
    const shuffled = this.hands[col].slice().sort(() => Math.random() - 0.5);
    for (const card of shuffled) {
      let to = null;
      if (['meteor', 'bolt', 'freeze', 'tornado', 'kingshot', 'harpoon', 'kamikaze'].includes(card.type)) {
        const list = card.type === 'freeze'
          ? enemies.filter((q) => !q.boss && !(q.frozenUntil > this.t))
          : (card.type === 'tornado' || card.type === 'harpoon' ? enemies.filter((q) => !q.boss) : enemies);
        if (card.type === 'kamikaze' && !allies.some((q) => q.kind === 'P')) continue;
        if (list.length) to = [list[0].r, list[0].c];
      } else if (card.type === 'defect') {
        const list = enemies.filter((q) => q.color === opp && q.kind !== 'Q' && !q.boss);
        if (list.length) to = [list[0].r, list[0].c];
      } else if (card.type === 'shield') {
        const king = allies.find((q) => q.kind === 'K' && !(q.shieldUntil > this.t));
        const tgt = king || allies.find((q) => !(q.shieldUntil > this.t));
        if (tgt) to = [tgt.r, tgt.c];
      } else if (card.type === 'evolve' || card.type === 'clone') {
        const list = allies.filter((q) => q.kind !== 'K' && q.kind !== 'Q');
        if (list.length) { const tgt = pick(list); to = [tgt.r, tgt.c]; }
      } else if (card.type === 'berserk') {
        const list = allies.filter((q) => q.kind === 'P' || q.kind === 'N');
        if (list.length) { const tgt = pick(list); to = [tgt.r, tgt.c]; }
      } else if (card.type === 'swap') {
        const king = allies.find((q) => q.kind === 'K');
        const underFire = king && this.attackers(opp, king.r, king.c).length > 0;
        const safeAllies = allies.filter((q) => q.kind !== 'K' && this.attackers(opp, q.r, q.c).length === 0);
        if (underFire && safeAllies.length) { const tgt = pick(safeAllies); to = [tgt.r, tgt.c]; }
      } else if (card.type === 'car' || card.type === 'corgi') {
        const bestRows = [0, 1, 2, 3, 4, 5, 6, 7].map((r) => ({
          r,
          cnt: enemies.filter((q) => q.r === r && (card.type === 'car' || q.kind === 'P')).length,
        })).sort((a, b) => b.cnt - a.cnt);
        if (bestRows[0].cnt > 0) to = [bestRows[0].r, 0];
      } else if (card.type === 'bomb') {
        const free = this.emptySquares();
        const near = free.filter(([r, c]) => enemies.some((q) => Math.max(Math.abs(q.r - r), Math.abs(q.c - c)) <= 1));
        if (near.length) to = pick(near);
      } else if (card.type === 'wall' || card.type === 'mine') {
        const free = this.emptySquares();
        if (free.length) to = pick(free);
      } else if (card.type === 'trojan') {
        const free = this.emptySquares().filter(([r]) => (col === 'w' ? r <= 3 : r >= 4));
        if (free.length) to = pick(free);
      } else if (card.type === 'paradrop' || card.type === 'resurrect') {
        if (card.type === 'resurrect' && !this.grave[col].length) continue;
        const free = this.emptySquares().filter(([r, c]) => card.type === 'resurrect' ? this.reviveSquareOk(col, r, c) : (col === 'w' ? r >= 4 : r <= 3));
        if (free.length) to = pick(free);
      } else if (card.type === 'timewarp' && this.bonus) {
        continue;
      } else if (card.type === 'reflect' && this.reflect[col]) {
        continue;
      }
      if (card.target === 'instant' || to) {
        if (this.castSpell(col, card.id, to)) return;
      }
    }
    if (!this.mut.nolimit && this.hands[col].length >= this.maxHand(col) && Math.random() < 0.4) {
      this.salvageCard(col, this.hands[col][0].id);
    }
  }

  // ---- хаос и аномалии
  emptySquares() {
    const out = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      if (!this.isLava(r, c) && !this.at(r, c) && !this.obst.has(r * 8 + c) && !this.items.has(r * 8 + c) && !this.stars.has(r * 8 + c) && !this.mines.has(r * 8 + c)) out.push([r, c]);
    }
    return out;
  }

  triggerGravity(dir) {
    const [dr, dc] = dir === 'up' ? [-1, 0] : dir === 'down' ? [1, 0] : dir === 'left' ? [0, -1] : [0, 1];
    const rOrder = dr > 0 ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    const cOrder = dc > 0 ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    for (const r of rOrder) {
      for (const c of cOrder) {
        const p = this.at(r, c);
        if (!p || (p.frozenUntil && p.frozenUntil > this.t)) continue;
        let nr = r, nc = c;
        while (true) {
          const rr = nr + dr, cc = nc + dc;
          if (!inb(rr, cc) || this.blocked(rr, cc) || this.isLava(rr, cc) || this.at(rr, cc)) break;
          nr = rr; nc = cc;
        }
        if (nr !== r || nc !== c) {
          this.board[r * 8 + c] = null;
          p.r = nr; p.c = nc;
          this.board[nr * 8 + nc] = p;
          const k = nr * 8 + nc;
          if (this.mines.has(k) && p.kind !== 'K') {
            const mo = this.mineOwners.get(k) || null;
            this.mines.delete(k); this.mineOwners.delete(k);
            this.ev('boom', nc + 0.5, nr + 0.5);
            this.kill(p, mo, 'bomb');
          }
        }
      }
    }
    this.ev('gravity', dir);
  }

  spawnBoss() {
    this.bossSpawned = true;
    const center = this.emptySquares().filter(([r, c]) => r >= 2 && r <= 5 && c >= 2 && c <= 5);
    const pool = center.length ? center : this.emptySquares();
    if (!pool.length) return;
    const [r, c] = pick(pool);
    this.add('x', 'N', r, c, { boss: true, hp: 2 });
    this.bossNextMove = this.t + 5;
    this.ev('bossspawn', c + 0.5, r + 0.5);
  }

  advanceLava() {
    this.lavaRing = Math.min(2, this.lavaRing + 1);
    this.ev('lava', this.lavaRing);
    for (const p of [...this.pieces.values()]) {
      if (this.isLava(p.r, p.c) && p.kind === 'K') {
        const safe = this.emptySquares();
        if (safe.length) {
          safe.sort((a, b) => (Math.abs(a[0] - p.r) + Math.abs(a[1] - p.c)) - (Math.abs(b[0] - p.r) + Math.abs(b[1] - p.c)));
          const [sr, sc] = safe[0];
          const oldR = p.r, oldC = p.c;
          this.board[oldR * 8 + oldC] = null;
          p.r = sr; p.c = sc; this.board[sr * 8 + sc] = p;
          this.ev('portal', oldC + 0.5, oldR + 0.5, sc + 0.5, sr + 0.5);
        }
      }
    }
  }

  spawnEvent() {
    const HEAVY = ['kingshot', 'bomb', 'air', 'bolt', 'meteor'];
    const ANOMALIES = ['gravity', 'blackout', 'revolt'];
    const crowd = [...this.pieces.values()].filter((q) => q.kind !== 'K' && !q.boss).length;
    let kind = pick(['car', 'corgi', 'catapult', 'wall', 'wall', 'hammer', 'portal', 'upgrade', 'upgrade', 'ufo', 'ufo', 'freeze', 'freeze', 'defect', 'defect', 'tornado', 'star', 'star', 'party', 'shield', 'shield', 'paradrop', 'paradrop', 'evolve', 'evolve', 'mine', 'mine', 'timewarp']);
    if (this.t >= this.nextEpic && crowd >= 12 && Math.random() < 0.7) {
      const pool = ['normandy', ...ANOMALIES];
      if (this.grave.w.length || this.grave.b.length) pool.push('risen');
      kind = pick(pool);
      this.nextEpic = this.t + (this.mut.turbo ? 35 : 85) + Math.random() * 40;
      this.nextHeavy = Math.max(this.nextHeavy, this.t + (this.mut.turbo ? 10 : 18));
    } else if (this.t >= this.nextHeavy && crowd >= 10 && Math.random() < 0.65) {
      kind = pick(HEAVY); this.nextHeavy = this.t + (this.mut.turbo ? 12 : 26) + Math.random() * 12;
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
      const [r, c] = pick(free); this.obst.set(r * 8 + c, { type: 'cat', until: this.t + 12, next: this.t + 1.5 });
    } else if (free.length && kind === 'wall' && count('wall') < 3) {
      const [r, c] = pick(free); this.obst.set(r * 8 + c, { type: 'wall', until: this.t + 10 });
    } else if (free.length && kind === 'hammer' && this.items.size < 3) {
      const [r, c] = pick(free); this.items.add(r * 8 + c);
    } else if (kind === 'kingshot' && this.guns.length < 2) {
      const kings = [...this.pieces.values()].filter((p) => p.kind === 'K');
      if (kings.length) {
        const targets = [...this.pieces.values()].filter((q) => q.kind !== 'K' && !q.boss);
        if (targets.length) {
          const s = pick(kings), t = pick(targets);
          this.guns.push({ s, t, age: 0, fired: false, self: false, tx: t.c + 0.5, ty: t.r + 0.5 });
        }
      }
    } else if (free.length && kind === 'bomb' && this.bombs.length < 3) {
      const [r, c] = pick(free); this.bombs.push({ r, c, left: 2.5 });
    } else if (kind === 'portal' && this.pieces.size >= 2) {
      const all = [...this.pieces.values()].filter((q) => !q.boss);
      if (all.length >= 2) {
        const a = pick(all); let b = pick(all); while (b === a) b = pick(all);
        const ar = a.r, ac = a.c;
        this.board[a.r * 8 + a.c] = b; this.board[b.r * 8 + b.c] = a;
        a.r = b.r; a.c = b.c; b.r = ar; b.c = ac;
        this.ev('portal', a.c + 0.5, a.r + 0.5, b.c + 0.5, b.r + 0.5);
      }
    } else if (kind === 'air' && this.planes.length < 1) {
      const d = pick([-1, 1]);
      this.planes.push({ x: d > 0 ? -1.5 : 9.5, row: Math.floor(Math.random() * 8), d, last: null });
      this.ev('plane', 0, 0);
    } else if (kind === 'meteor' && this.strikes.filter((k) => k.type === 'meteor').length < 1) {
      const r = Math.floor(Math.random() * 8), c = Math.floor(Math.random() * 8);
      this.strikes.push({ type: 'meteor', r, c, left: 1.9, total: 1.9, rad: 0 });
      this.ev('warn', c + 0.5, r + 0.5, 'meteor');
    } else if (kind === 'bolt' && this.strikes.filter((k) => k.type === 'bolt').length < 2) {
      const ts = [...this.pieces.values()].filter((q) => q.kind !== 'K' && !q.boss);
      if (ts.length) { const t = pick(ts); this.strikes.push({ type: 'bolt', r: t.r, c: t.c, left: 0.75, total: 0.75, rad: 0 }); this.ev('warn', t.c + 0.5, t.r + 0.5, 'bolt'); }
    } else if (kind === 'ufo' && free.length) {
      const ts = [...this.pieces.values()].filter((q) => q.kind !== 'K' && !q.boss);
      if (ts.length) {
        const t = pick(ts), [r, c] = pick(free), fr = t.r, fc = t.c;
        this.board[fr * 8 + fc] = null; t.r = r; t.c = c; this.board[r * 8 + c] = t;
        this.ev('ufo', fc + 0.5, fr + 0.5, c + 0.5, r + 0.5);
      }
    } else if (kind === 'freeze') {
      const ts = [...this.pieces.values()].filter((q) => q.kind !== 'K' && !q.boss && !(q.frozenUntil > this.t));
      if (ts.length && [...this.pieces.values()].filter((q) => q.frozenUntil > this.t).length < 2) {
        const q = pick(ts); q.frozenUntil = this.t + 9; this.ev('freeze', q.c + 0.5, q.r + 0.5);
      }
    } else if (kind === 'defect') {
      const ts = [...this.pieces.values()].filter((q) => q.kind !== 'K' && q.kind !== 'P' && !q.boss && !q.trojanOwner);
      if (ts.length) { const q = pick(ts); q.color = other(q.color); this.ev('defect', q.c + 0.5, q.r + 0.5, q.color); }
    } else if (kind === 'tornado') {
      const cr = 1 + Math.floor(Math.random() * 6), cc = 1 + Math.floor(Math.random() * 6);
      const near = [...this.pieces.values()].filter((q) => q.kind !== 'K' && !q.boss && Math.max(Math.abs(q.r - cr), Math.abs(q.c - cc)) <= 1);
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
    } else if (kind === 'normandy') {
      this.ev('normandy');
      for (let i = 0; i < 4; i++) {
        const q = [...this.pieces.values()].filter((x) => x.kind !== 'K' && !x.boss);
        const t = q.length ? pick(q) : null;
        const r = t && Math.random() < 0.5 ? t.r : Math.floor(Math.random() * 8), c = t && r === t.r ? t.c : Math.floor(Math.random() * 8);
        const d = 1.1 + i * 0.5;
        this.strikes.push({ type: 'air', r, c, left: d, total: d, rad: 0 });
        this.ev('shellwarn', c + 0.5, r + 0.5, i);
      }
      this.later.push({ at: this.t + 3.6, fn: () => this.landing() });
    } else if (kind === 'gravity' && !this.gravWarn) {
      const dir = pick(['up', 'down', 'left', 'right']);
      this.gravWarn = { dir, left: 2.0, total: 2.0 };
      this.ev('gravwarn', dir);
    } else if (kind === 'blackout' && this.blackoutUntil <= this.t) {
      this.blackoutUntil = this.t + 15;
      this.ev('blackout');
    } else if (kind === 'revolt' && this.revoltUntil <= this.t) {
      this.revoltUntil = this.t + 15;
      for (const q of this.pieces.values()) {
        if (q.kind === 'K' || q.boss) continue;
        q.origKind = q.kind;
        q.kind = q.kind === 'P' ? 'N' : 'P';
      }
      this.ev('revolt');
    } else if (kind === 'shield') {
      const ts = [...this.pieces.values()].filter((q) => !q.boss && !(q.shieldUntil > this.t));
      if (ts.length) { const q = pick(ts); q.shieldUntil = this.t + 10; this.ev('shield', q.c + 0.5, q.r + 0.5); }
    } else if (kind === 'paradrop') {
      const cnt = { w: 0, b: 0 };
      for (const q of this.pieces.values()) if (q.color === 'w' || q.color === 'b') cnt[q.color]++;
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
      const ts = [...this.pieces.values()].filter((q) => q.kind !== 'K' && !q.boss);
      if (ts.length) {
        const q = pick(ts); const to = pick(['N', 'B', 'R', 'Q'].filter((x) => x !== q.kind));
        q.kind = to; this.ev('evolve', q.c + 0.5, q.r + 0.5, q.color, to);
      }
    } else if (kind === 'mine' && free.length && this.mines.size < 3) {
      const [r, c] = pick(free); this.mines.add(r * 8 + c); this.ev('minespawn', c + 0.5, r + 0.5);
    } else if (kind === 'timewarp') {
      this.bonus = false; this.turn = other(this.turn); this.spellsUsed[this.turn] = 0; this.deadline = this.t + this.turnTime;
      if (this.mode === 'bot' && this.turn === 'b') this.nextMove = this.t + 1.2;
      this.ev('timewarp', this.turn);
    } else if (kind === 'risen') {
      let any = false;
      for (const col of ['w', 'b']) {
        const entry = this.strongestInGrave(col);
        if (!entry) continue;
        const spots = this.emptySquares().filter(([r]) => (col === 'w' ? r >= 4 : r <= 3));
        if (!spots.length) continue;
        const [rr, cc] = pick(spots);
        this.revivePiece(col, entry, rr, cc); any = true;
      }
      if (any) this.ev('risen');
    } else if (kind === 'upgrade') {
      const pawns = [...this.pieces.values()].filter((p) => p.kind === 'P');
      if (pawns.length) { const p = pick(pawns); p.kind = 'Q'; this.ev('upgrade', p.c + 0.5, p.r + 0.5, p.color); }
    }
  }

  landing() {
    const cnt = { w: 0, b: 0 };
    for (const q of this.pieces.values()) if (q.color === 'w' || q.color === 'b') cnt[q.color]++;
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
    if ([...this.pieces.values()].filter((q) => !q.boss).every((q) => q.kind === 'K')) { this.finish(null, 'stalemate'); return; }
    if (this.t > MAX_GAME) { this.finish(null, 'time'); return; }

    if (this.revoltUntil > 0 && this.t >= this.revoltUntil) {
      this.revoltUntil = 0;
      for (const q of this.pieces.values()) {
        if (q.origKind) { q.kind = q.origKind; delete q.origKind; }
      }
      this.ev('revoltend');
    }

    if (this.gravWarn) {
      this.gravWarn.left -= dt;
      if (this.gravWarn.left <= 0) {
        const dir = this.gravWarn.dir;
        this.gravWarn = null;
        this.triggerGravity(dir);
      }
    }

    if (this.lavaRing < 2 && this.t >= this.nextLava) {
      this.advanceLava();
      this.nextLava = this.t + (this.mut.turbo ? 45 : 90);
      this.lavaTick = this.t + 6;
    }
    if (this.lavaRing > 0 && this.t >= this.lavaTick) {
      this.lavaTick = this.t + 6;
      for (const p of [...this.pieces.values()]) {
        if (p.kind !== 'K' && !p.boss && this.isLava(p.r, p.c)) {
          this.ev('burn', p.c + 0.5, p.r + 0.5);
          this.kill(p);
        }
      }
    }

    if (this.mut.classic && !this.bossSpawned && this.t >= this.bossAt) this.spawnBoss();
    const boss = [...this.pieces.values()].find((q) => q.boss);
    if (boss && this.t >= this.bossNextMove) {
      this.bossNextMove = this.t + 5;
      const ms = this.moves(boss);
      if (ms.length) {
        const caps = ms.filter(([r, c]) => this.at(r, c));
        const [nr, nc] = caps.length ? pick(caps) : pick(ms);
        const v = this.at(nr, nc);
        const fr = boss.r, fc = boss.c;
        this.board[fr * 8 + fc] = null;
        if (v && !this.kill(v)) {
          this.board[fr * 8 + fc] = boss;
        } else {
          boss.r = nr; boss.c = nc; this.board[nr * 8 + nc] = boss;
          this.ev('move', fr + 0.5, fc + 0.5, nr + 0.5, nc + 0.5, v ? 1 : 0);
        }
      }
    }

    for (const p of [...this.pieces.values()]) {
      if (p.trojanOwner && (this.t >= p.trojanAt || this.moveCount >= p.trojanMove)) {
        this.detonateTrojan(p);
      }
    }

    if (this.mode === 'bot' && this.turn === 'b') {
      if (this.t >= this.nextMove) this.botMove();
    } else if (this.t >= this.nextPassCheck) {
      this.nextPassCheck = this.t + 0.5;
      if (!this.hasMoves(this.turn)) {
        this.bonus = false;
        this.turn = other(this.turn);
        this.spellsUsed[this.turn] = 0;
        this.deadline = this.t + this.turnTime;
      }
    }
    if ((this.mode === 'pvp' || this.turn === 'w') && this.t >= this.deadline && !this.over) {
      const who = this.turn;
      if (this.timeouts[who] >= MAX_AFK) { this.finish(other(who), 'timeout'); return; }
      this.ev('timeout', who);
      this.autoMove();
    }

    if (this.mut.classic && this.t >= this.nextEvent) {
      this.spawnEvent();
      this.nextEvent = this.t + (this.mut.turbo ? 3 + Math.random() * 1.5 : 7 + Math.random() * 6);
    }

    const wEng3 = this.hasUpg('w', 'eng_3');
    const bEng3 = this.hasUpg('b', 'eng_3');
    for (const [k, o] of [...this.obst]) {
      if (this.t >= o.until) { this.obst.delete(k); continue; }
      const or = Math.floor(k / 8), oc = k % 8;
      if (o.type === 'cat' && this.t >= o.next) {
        o.next = this.t + 2.2;
        let owner = o.owner || null;
        if (!owner) {
          if (wEng3 && !bEng3) owner = 'w';
          else if (bEng3 && !wEng3) owner = 'b';
        }
        const ts = [...this.pieces.values()].filter((p) => p.kind !== 'K' && !p.boss && (!owner || p.color !== owner));
        if (ts.length) {
          this.shots.push({ sx: oc + 0.5, sy: or + 0.5, target: pick(ts), t: 0, owner });
          this.ev('catapult');
        }
      } else if (o.type === 'turret' && this.t >= o.next) {
        o.next = this.t + (this.hasUpg(o.owner, 'eng_3') ? 7 : 12);
        const ts = [...this.pieces.values()].filter((p) => p.color !== o.owner && p.kind !== 'K');
        if (ts.length) {
          const tgt = pick(ts);
          this.ev('turretshot', oc + 0.5, or + 0.5, tgt.c + 0.5, tgt.r + 0.5, o.owner);
          this.kill(tgt, o.owner, 'bomb');
        }
      } else if (o.type === 'wall' && o.elec && this.t >= (o.next || 0)) {
        o.next = this.t + 7;
        const adj = [...this.pieces.values()].filter((p) => p.color !== o.owner && p.kind !== 'K' && !p.boss && Math.max(Math.abs(p.r - or), Math.abs(p.c - oc)) === 1);
        if (adj.length) {
          const tgt = pick(adj);
          this.ev('bolt', tgt.c + 0.5, tgt.r + 0.5);
          this.kill(tgt, o.owner, 'bomb');
        }
      }
    }
    for (const s of this.shots) { s.t += dt / 0.7; if (s.t >= 1 && this.pieces.has(s.target.id)) this.kill(s.target, s.owner || null); }
    this.shots = this.shots.filter((s) => s.t < 1);

    for (const car of this.cars) {
      car.x += car.d * 7 * dt;
      for (const p of [...this.pieces.values()]) if (p.kind !== 'K' && (!car.owner || p.color !== car.owner) && Math.abs(p.r - car.row) < 0.45 && Math.abs(p.c + 0.5 - car.x) < 0.75) this.kill(p, car.owner || null, 'car');
    }
    this.cars = this.cars.filter((c) => c.x > -1.9 && c.x < 9.9);

    for (const dog of this.corgis) {
      dog.x += dog.d * 3.75 * dt; dog.ph += dt * 18;
      for (const p of [...this.pieces.values()]) if (p.kind === 'P' && (!dog.owner || p.color !== dog.owner) && Math.abs(p.r - dog.row) < 0.4 && Math.abs(p.c + 0.5 - dog.x) < 0.425) this.kill(p, dog.owner || null);
    }
    this.corgis = this.corgis.filter((d) => d.x > -1.5 && d.x < 9.5);

    for (const g of this.guns) {
      g.age += dt;
      if (this.pieces.has(g.t.id)) { g.tx = g.t.c + 0.5; g.ty = g.t.r + 0.5; }
      if (!g.fired && g.age >= 0.7) {
        g.fired = true; this.ev('gun');
        if (this.pieces.has(g.t.id) && this.pieces.has(g.s.id)) {
          const killed = this.kill(g.t, g.owner || null);
          if (killed && g.owner) this.registerPieceKill(g.s, g.t);
        }
      }
    }
    this.guns = this.guns.filter((g) => g.age < 1.0 && this.pieces.has(g.s.id));

    for (const b of this.bombs) {
      b.left -= dt;
      if (b.left <= 0) {
        this.ev('boom', b.c + 0.5, b.r + 0.5);
        for (const p of [...this.pieces.values()]) if (p.kind !== 'K' && (!b.owner || p.color !== b.owner) && Math.max(Math.abs(p.r - b.r), Math.abs(p.c - b.c)) <= 1) this.kill(p, b.owner || null, 'bomb');
      }
    }
    this.bombs = this.bombs.filter((b) => b.left > 0);

    for (const pl of this.planes) {
      pl.x += pl.d * 6 * dt;
      const cell = Math.floor(pl.x);
      if (cell >= 0 && cell < 8 && cell !== pl.last) {
        pl.last = cell;
        const hitChance = pl.owner ? 0.35 : 0.22;
        if (Math.random() < hitChance) this.strikes.push({ type: 'air', r: pl.row, c: cell, left: 0.75, total: 0.75, rad: 0, owner: pl.owner || null });
      }
    }
    this.planes = this.planes.filter((a) => a.x > -2.5 && a.x < 10.5);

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
      if (k.type === 'bolt' && Math.random() < 0.45) {
        const nb = [...this.pieces.values()].filter((q) =>
          q.kind !== 'K' &&
          (!k.owner || q.color !== k.owner) &&
          !dead.includes(q) &&
          Math.max(Math.abs(q.r - k.r), Math.abs(q.c - k.c)) === 1
        );
        if (nb.length) { const q = pick(nb); dead.push(q); this.ev('bolt', q.c + 0.5, q.r + 0.5); }
      }
      for (const q of dead) this.kill(q, k.owner || null, 'bomb');
    }
    this.strikes = this.strikes.filter((k) => k.left > 0);
  }

  awards(wNick, bNick) {
    const names = { w: wNick || 'Белые', b: bNick || 'Чёрные' };
    const out = [];
    const pickTop = (field, icon, title, unit) => {
      const wv = this.stats.w[field] || 0, bv = this.stats.b[field] || 0;
      const best = Math.max(wv, bv);
      if (best <= 0) return;
      const who = wv >= bv ? 'w' : 'b';
      out.push({ icon, title, who: names[who], detail: `${best} ${unit}` });
    };
    pickTop('bombKills', '💣', 'Подрывник', 'взрывами');
    pickTop('revives', '⚰', 'Некромант года', 'воскр.');
    pickTop('carDeaths', '🚗', 'Жертва болида', 'попад.');
    pickTop('spellsCast', '🃏', 'Карточный шулер', 'карт');
    pickTop('steals', '🕵', 'Главный вор', 'краж');
    pickTop('soulsEarned', '🔮', 'Олигарх душ', 'душ');
    pickTop('bossKills', '🤖', 'Охотник на босса', 'босс');
    pickTop('evCast', '🌪', 'Повелитель хаоса', 'ивент.');
    let mvpCol = null, mvp = null;
    for (const col of ['w', 'b']) {
      const bp = this.bestPiece[col];
      if (bp && (!mvp || bp.kills > mvp.kills)) { mvp = bp; mvpCol = col; }
    }
    if (mvp && mvp.kills >= 2) {
      const pNames = { P: 'пешка', N: 'конь', B: 'слон', R: 'ладья', Q: 'ферзь', K: 'король' };
      out.push({ icon: '👑', title: 'Самая кровавая фигура', who: names[mvpCol], detail: `${pNames[mvp.kind] || mvp.kind} (${mvp.kills} убийств)` });
    }
    return out.slice(0, 5);
  }

  snapshot() {
    const ev = this.events; this.events = [];
    const boss = [...this.pieces.values()].find((q) => q.boss);
    return {
      t: 'snap', turn: this.turn, over: this.over, mc: this.moveCount,
      tl: (this.mode === 'pvp' || this.turn === 'w') ? Math.max(0, Math.round(this.deadline - this.t)) : null,
      p: [...this.pieces.values()].map((p) => [p.id, p.r, p.c, p.color, p.kind, p.revived ? 1 : 0, p.kills || 0, p.berserk ? 1 : 0, p.boss ? p.hp : 0]),
      o: [...this.obst].map(([k, o]) => [Math.floor(k / 8), k % 8, o.type, o.owner || '', o.elec ? 1 : 0]),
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
      rf: this.reflect,
      emp: { w: Math.max(0, Math.ceil(this.empUntil.w - this.t)), b: Math.max(0, Math.ceil(this.empUntil.b - this.t)) },
      hc: { w: this.hands.w.length, b: this.hands.b.length },
      evc: { w: this.evCard.w ? 1 : 0, b: this.evCard.b ? 1 : 0 },
      sp: this.spellsUsed,
      ms: { w: this.maxSpellsPerTurn('w'), b: this.maxSpellsPerTurn('b') },
      mh: { w: this.maxHand('w'), b: this.maxHand('b') },
      grave: { w: this.grave.w, b: this.grave.b },
      rc: { w: this.reviveCostMap('w'), b: this.reviveCostMap('b') },
      pity: this.pity,
      cm: { w: this.t - this.lastKillT.w <= 12 ? this.combo.w : 0, b: this.t - this.lastKillT.b <= 12 ? this.combo.b : 0 },
      grav: this.gravWarn ? [this.gravWarn.dir, r2(this.gravWarn.left), this.gravWarn.total] : null,
      bo: Math.max(0, Math.ceil(this.blackoutUntil - this.t)),
      rv: Math.max(0, Math.ceil(this.revoltUntil - this.t)),
      lv: this.lavaRing,
      bossHp: boss ? boss.hp : 0,
      mut: this.mut,
      ev,
    };
  }
}

module.exports = { Match, TURN_TIME, normMut, EV_CRAFT_CARDS, EV_CRAFT_SOULS };

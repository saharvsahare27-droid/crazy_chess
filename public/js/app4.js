'use strict';
// Режим на четверых и 2×2: лобби с мутаторами, карты, мифики, кладбище, жертва, прокачка, подарки союзнику, стикеры, ачивки.
(function () {
  const CW = window.CW, A = () => CW.app, $ = (id) => document.getElementById(id);
  const R = new CW.Renderer4($('board4'));
  R.onSound = (n) => CW.audio.play(n);
  const G = { room: null, game: null, snap: null, level: 2, lastMode: null, lastTeams: false,
    spellSel: null, evSel: null, reviveSel: null, sacSel: false, stickerSel: null, lastHandSig: '', lastEvSig: '', lastTreeSig: '', lastGraveSig: '' };
  const REASON = { king: 'Остался один король', timeout: 'Не успели ходить', resign: 'Сдались', time: 'Время вышло — ничья', abandoned: 'Партия брошена' };

  function setLevelButtons(sel) {
    document.querySelectorAll(sel + ' button').forEach((b) => b.classList.toggle('on', Number(b.dataset.l) === G.level));
  }
  G.level = Number(A().store('cw_level4')) || 2;
  document.querySelectorAll('#levels4 button').forEach((b) => b.addEventListener('click', () => { G.level = Number(b.dataset.l); A().store('cw_level4', String(G.level)); setLevelButtons('#levels4'); }));
  setLevelButtons('#levels4');
  A().bindMut('mut-room4', 'tt-room4', (m) => { if (G.room && G.room.host) A().send({ t: 'mut', mut: m }); });

  $('btn-four').addEventListener('click', () => { CW.audio.unlock(); G.lastMode = null; G.lastTeams = false; A().send({ t: 'bot4', level: Number(A().store('cw_level')) || 2, mut: A().readMut('mut-menu', 'tt-menu') }); });
  $('btn-create4').addEventListener('click', () => { CW.audio.unlock(); A().send({ t: 'create4', mut: A().readMut('mut-menu', 'tt-menu') }); });
  $('btn-team').addEventListener('click', () => { CW.audio.unlock(); G.lastMode = 'field'; G.lastTeams = true; A().send({ t: 'bot4', mode: 'field', level: Number(A().store('cw_level')) || 2, mut: A().readMut('mut-menu', 'tt-menu') }); });
  $('btn-team-cross').addEventListener('click', () => { CW.audio.unlock(); G.lastMode = 'cross'; G.lastTeams = true; A().send({ t: 'bot4', teams: true, level: Number(A().store('cw_level')) || 2, mut: A().readMut('mut-menu', 'tt-menu') }); });
  $('btn-create-team').addEventListener('click', () => { CW.audio.unlock(); A().send({ t: 'create4', mode: 'field', mut: A().readMut('mut-menu', 'tt-menu') }); });
  $('btn-room4-start').addEventListener('click', () => A().send({ t: 'start4', level: G.level }));
  $('btn-room4-leave').addEventListener('click', () => { A().send({ t: 'leave' }); G.room = null; A().show('menu'); });
  $('btn-copy-code4').addEventListener('click', () => G.room && A().copy(G.room.code, 'Код скопирован'));
  $('btn-copy-link4').addEventListener('click', () => G.room && A().copy(location.origin + '/?room=' + G.room.code, 'Ссылка скопирована'));

  function clearSpell4() {
    G.spellSel = null; G.evSel = null; G.reviveSel = null; G.sacSel = false; G.stickerSel = null;
    R.spellTargets = []; R.spellHoverRow = null; R.spellAoe = null;
    $('spell-hint4').classList.add('hidden');
    $('btn-spell-cancel4').classList.add('hidden');
    $('sticker-pop').classList.add('hidden');
    $('grav-pop').classList.add('hidden');
    G.lastHandSig = ''; G.lastEvSig = '';
    if (G.snap) updateSpells4();
  }
  function emptyCells4(col, anyRow) {
    const m = G.snap, occ = new Set(m.p.map((x) => x[1] * m.n + x[2]));
    const mines = new Set((m.m || []).map((x) => x[0] * m.n + x[1]));
    const stars = new Set((m.y || []).map((x) => x[0] * m.n + x[1]));
    const out = [];
    const homeOk = (r, c) => {
      if (m.L === 'field') { const top = col === 'y' || col === 'g', left = col === 'r' || col === 'y'; return (top ? r >= 4 && r <= 8 : r >= 7 && r <= 11) && (left ? c < 8 : c >= 8); }
      const idx = ['r', 'b', 'y', 'g'].indexOf(col);
      let rr = r, cc = c;
      for (let i = 0; i < (4 - idx) % 4; i++) [rr, cc] = [cc, 13 - rr];
      return rr >= 6 && rr <= 11;
    };
    for (let r = 0; r < m.n; r++) for (let c = 0; c < m.n; c++) {
      if (!R.valid(r, c)) continue;
      const k = r * m.n + c;
      if (occ.has(k) || mines.has(k) || stars.has(k)) continue;
      if (!anyRow && !homeOk(r, c)) continue;
      out.push([r, c]);
    }
    return out;
  }
  function sameTeam(a, b) {
    if (!G.game || !G.game.teams) return a === b;
    const grp = G.game.mode === 'field' ? ['r', 'b'] : ['r', 'y'];
    return grp.includes(a) === grp.includes(b);
  }
  function spellTargets4(card) {
    const g = G.game, m = G.snap; if (!g || !m || !card) return [];
    const me = g.you, owned = new Set((m.upg && m.upg[me]) || []), out = [];
    if (card.target === 'row') {
      for (let r = 0; r < m.n; r++) for (let c = 0; c < m.n; c++) if (R.valid(r, c)) out.push([r, c]);
      return out;
    }
    if (['meteor', 'bolt', 'freeze', 'tornado'].includes(card.type)) {
      for (const [, r, c, col, kind] of m.p) if (!sameTeam(col, me) && kind !== 'K') out.push([r, c]);
    } else if (card.type === 'defect') {
      for (const [, r, c, col, kind] of m.p) if (!sameTeam(col, me) && kind !== 'K' && kind !== 'Q') out.push([r, c]);
    } else if (card.type === 'shield') {
      for (const [, r, c, col] of m.p) if (sameTeam(col, me)) out.push([r, c]);
    } else if (card.type === 'evolve' || card.type === 'clone') {
      for (const [, r, c, col, kind, ctl] of m.p) if ((ctl || col) === me && kind !== 'K' && kind !== 'Q') out.push([r, c]);
    } else if (card.type === 'swap' || card.type === 'berserk') {
      for (const [, r, c, col, kind, ctl] of m.p) if ((ctl || col) === me && kind !== 'K') out.push([r, c]);
    } else if (card.type === 'mine' || card.type === 'bomb') {
      return emptyCells4(me, true);
    } else if (card.type === 'paradrop') {
      return emptyCells4(me, false);
    } else if (card.type === 'resurrect') {
      return emptyCells4(me, owned.has('necro_2'));
    }
    return out;
  }
  function updateSpells4() {
    const g = G.game, m = G.snap; if (!g || !m) return;
    const me = g.you, mySouls = (m.souls && m.souls[me]) || 0;
    const owned = new Set((m.upg && m.upg[me]) || []);
    const myGrave = (m.grave && m.grave[me]) || [];
    const oppGrave = []; ['r', 'b', 'y', 'g'].forEach((c) => { if (!sameTeam(c, me) && m.grave && m.grave[c]) oppGrave.push(...m.grave[c]); });
    const myCosts = (m.rc && m.rc[me]) || { P: 2, N: 4, B: 4, R: 6, Q: 10 };
    const cards = m.cards || [];
    const maxH = (m.mh && m.mh[me]) || 3;
    const used = (m.sp && m.sp[me]) || 0;
    const maxSp = (m.ms && m.ms[me]) || 1;
    const myEmp = (m.emp && m.emp[me]) || 0;
    const myRf = !!(m.rf && m.rf[me]);
    const myTurn = !m.over && m.turn === me && myEmp <= 0;
    const myPity = (m.pity && m.pity[me]) || 0;
    const dropPct = owned.has('magic_2') ? 80 : 50;

    $('spell-count4').textContent = `${cards.length}/${maxH >= 50 ? '∞' : maxH}`;
    $('spell-uses4').textContent = !m.over && m.turn === me ? (myEmp > 0 ? '· ЭМИ!' : `· кастов: ${Math.max(0, maxSp - used)}`) : '';
    $('rf-badge4').classList.toggle('hidden', !myRf);
    $('emp-badge4').classList.toggle('hidden', myEmp <= 0);
    if (myEmp > 0) $('emp-badge4').textContent = `🔇 ${myEmp} с`;
    $('spell-pity4').classList.toggle('hidden', !(myPity >= 2 && cards.length < maxH && !m.over));
    if (myPity >= 2) $('spell-pity4').textContent = '100% след. пешка!';
    const evCard = m.evCard || null;
    const canCraft = !m.over && myEmp <= 0 && cards.length >= 3;
    const canEvCraft = !m.over && myEmp <= 0 && !evCard && cards.length >= 2 && mySouls >= 4;
    $('btn-craft4').disabled = !canCraft; $('btn-craft4').classList.toggle('ready', canCraft);
    $('btn-evcraft4').disabled = !canEvCraft; $('btn-evcraft4').classList.toggle('ready', canEvCraft);
    const evSig = JSON.stringify([evCard, myTurn, mySouls, myEmp > 0, G.evSel && G.evSel.id, m.over, !!m.grav]);
    if (evSig !== G.lastEvSig) {
      G.lastEvSig = evSig;
      const slot = $('ev-slot4'); slot.textContent = '';
      if (!evCard) {
        const em = document.createElement('div'); em.className = 'ev-empty';
        em.innerHTML = '<b>🌪 ИВЕНТ-СЛОТ</b><span>' + (m.mut && m.mut.turbo ? '14%' : '7%') + ' с пешки<br>или 2 карты + 4🔮</span>';
        slot.append(em);
      } else {
        const ui = A().EV_UI[evCard.type] || { icon: '🌪', name: evCard.type, desc: '', col: '#ff9f43' };
        const wrap = document.createElement('div'); wrap.className = 'ecard-wrap';
        const b = document.createElement('button'); b.type = 'button';
        b.className = 'ecard' + (G.evSel && G.evSel.id === evCard.id ? ' active' : '');
        let blocked = !myTurn || mySouls < evCard.cost;
        if (evCard.type === 'ev_gravity' && m.grav) blocked = true;
        if (evCard.type === 'ev_risen' && !['r','b','y','g'].some((cc) => m.grave && m.grave[cc] && m.grave[cc].length)) blocked = true;
        b.disabled = blocked;
        const si = document.createElement('span'); si.className = 'si'; si.textContent = ui.icon;
        const sn = document.createElement('span'); sn.className = 'sn'; sn.textContent = ui.name;
        const sd = document.createElement('span'); sd.className = 'sd'; sd.textContent = ui.desc;
        const sc = document.createElement('span'); sc.className = 'scost'; sc.textContent = evCard.cost > 0 ? `Каст: ${evCard.cost} 🔮` : 'БЕСПЛАТНО +2🔮';
        b.append(si, sn, sd, sc);
        b.addEventListener('click', () => {
          CW.audio.unlock();
          if (blocked) return;
          if (G.evSel && G.evSel.id === evCard.id) { clearSpell4(); return; }
          if (evCard.target === 'instant') { A().send({ t: 'evcast4', arg: null }); clearSpell4(); return; }
          if (evCard.target === 'dir') {
            R.selected = null; R.hints = []; G.spellSel = null; G.reviveSel = null; G.sacSel = false; G.stickerSel = null; G.evSel = evCard;
            CW.modalCtx = '4p'; $('grav-pop').classList.remove('hidden');
            $('spell-hint4').textContent = 'Выбери направление гравитации!';
            $('spell-hint4').classList.remove('hidden'); $('btn-spell-cancel4').classList.remove('hidden');
            G.lastEvSig = ''; updateSpells4(); return;
          }
          R.selected = null; R.hints = []; G.spellSel = null; G.reviveSel = null; G.sacSel = false; G.stickerSel = null; G.evSel = evCard;
          let tgts = [];
          if (evCard.target === 'row') {
            for (let r = 0; r < m.n; r++) for (let c = 0; c < m.n; c++) if (R.valid(r, c)) tgts.push([r, c]);
          } else if (evCard.type === 'ev_ufo') {
            for (const [, r, c, col, kind] of m.p) if (!sameTeam(col, me) && kind !== 'K') tgts.push([r, c]);
          }
          if (!tgts.length) { A().toast('Нет подходящих целей', true); G.evSel = null; return; }
          R.spellColor = ui.col; R.spellTargets = evCard.target === 'row' ? [] : tgts; R.spellHoverRow = null;
          $('spell-hint4').textContent = evCard.target === 'row' ? `Кликни ряд: ${ui.name}` : `Выбери цель: ${ui.name}`;
          $('spell-hint4').classList.remove('hidden'); $('btn-spell-cancel4').classList.remove('hidden');
          G.lastEvSig = ''; updateSpells4();
        });
        const del = document.createElement('button'); del.type = 'button'; del.className = 'scard-del';
        del.textContent = '×+3'; del.disabled = !!m.over;
        del.addEventListener('click', (e) => { e.stopPropagation(); CW.audio.unlock(); if (G.evSel) clearSpell4(); A().send({ t: 'evsalvage4' }); });
        wrap.append(b, del); slot.append(wrap);
      }
    }
    $('btn-grave4').classList.toggle('has-rev', !m.over && myGrave.some((x) => mySouls >= (myCosts[x.kind] || 2)));
    $('gift-bar4').classList.toggle('hidden', !g.teams);
    if (g.teams) {
      const ally = g.mode === 'field' ? { r: 'b', b: 'r', y: 'g', g: 'y' }[me] : { r: 'y', y: 'r', b: 'g', g: 'b' }[me];
      const allyAlive = (m.alive || []).includes(ally);
      $('btn-gift-soul').disabled = !allyAlive || mySouls < 1 || m.over;
      $('btn-gift-shield').disabled = !allyAlive || mySouls < 2 || m.over;
    }

    const sig = JSON.stringify([cards, myTurn, used, maxSp, G.spellSel && G.spellSel.id, dropPct, myPity, m.over, myEmp > 0]);
    if (sig !== G.lastHandSig) {
      G.lastHandSig = sig;
      const box = $('spell-hand4'); box.textContent = '';
      if (!cards.length) {
        const em = document.createElement('div'); em.className = 'spell-empty';
        em.textContent = myPity >= 2 ? 'Следующий ход пешкой даст карту!' : `Ходи пешкой — ${dropPct}% шанс карты (×3 гарант)`;
        box.append(em);
      } else {
        for (const c of cards) {
          const ui = A().SPELL_UI[c.type] || { icon: '✨', name: c.type, desc: '', tag: '', col: '#ffd23c' };
          const wrap = document.createElement('div'); wrap.className = 'scard-wrap';
          const b = document.createElement('button'); b.type = 'button';
          b.className = 'scard' + (c.mythic || ui.mythic ? ' mythic' : '') + (G.spellSel && G.spellSel.id === c.id ? ' active' : '');
          b.disabled = !myTurn || used >= maxSp;
          const si = document.createElement('span'); si.className = 'si'; si.textContent = ui.icon;
          const sn = document.createElement('span'); sn.className = 'sn'; sn.textContent = ui.name;
          const sd = document.createElement('span'); sd.className = 'sd'; sd.textContent = ui.desc;
          const st = document.createElement('span'); st.className = 'st'; st.textContent = ui.tag;
          b.append(si, sn, sd, st);
          b.addEventListener('click', () => {
            CW.audio.unlock();
            if (!myTurn || used >= maxSp) return;
            if (G.spellSel && G.spellSel.id === c.id) { clearSpell4(); return; }
            if (c.target === 'instant') { A().send({ t: 'spell4', id: c.id }); clearSpell4(); return; }
            R.selected = null; R.hints = []; G.evSel = null; G.reviveSel = null; G.sacSel = false; G.stickerSel = null; G.spellSel = c; $('grav-pop').classList.add('hidden');
            const tgts = spellTargets4(c);
            if (!tgts.length) { A().toast('Нет подходящих целей', true); G.spellSel = null; return; }
            R.spellColor = ui.col; R.spellTargets = c.target === 'row' ? [] : tgts; R.spellHoverRow = null;
            $('spell-hint4').textContent = c.target === 'row' ? `Кликни ряд: ${ui.name}` : `Выбери цель: ${ui.name}`;
            $('spell-hint4').classList.remove('hidden'); $('btn-spell-cancel4').classList.remove('hidden');
            G.lastHandSig = ''; updateSpells4();
          });
          const del = document.createElement('button'); del.type = 'button'; del.className = 'scard-del';
          del.textContent = `×+${c.mythic ? 3 : 1}`; del.disabled = !!m.over;
          del.addEventListener('click', (e) => { e.stopPropagation(); CW.audio.unlock(); if (G.spellSel && G.spellSel.id === c.id) clearSpell4(); A().send({ t: 'salvage4', id: c.id }); });
          wrap.append(b, del); box.append(wrap);
        }
      }
    }
    if (CW.modalCtx === '4p' && !$('tree-modal').classList.contains('hidden')) {
      const tsig = JSON.stringify([mySouls, [...owned], m.over]);
      if (tsig !== G.lastTreeSig) {
        G.lastTreeSig = tsig;
        $('tree-souls').textContent = '🔮 ' + mySouls;
        A().renderTreeInto(mySouls, owned, m.over, A().TREE_UI.slice(0, 4), (id) => A().send({ t: 'upgrade4', node: id }));
      }
    }
    if (CW.modalCtx === '4p' && !$('grave-modal').classList.contains('hidden')) {
      const gsig = JSON.stringify([mySouls, myGrave, oppGrave, myCosts, owned.has('necro_2'), m.over]);
      if (gsig !== G.lastGraveSig) {
        G.lastGraveSig = gsig;
        $('grave-souls').textContent = '🔮 ' + mySouls;
        A().renderGraveInto(mySouls, myGrave, oppGrave, myCosts, owned.has('necro_2'), m.over, (entry) => {
          const tgts = emptyCells4(G.game.you, owned.has('necro_2'));
          if (!tgts.length) { A().toast('Нет свободных клеток!', true); return; }
          $('grave-modal').classList.add('hidden');
          R.selected = null; R.hints = []; G.spellSel = null; G.sacSel = false; G.stickerSel = null; G.reviveSel = entry;
          R.spellColor = '#5affa0'; R.spellTargets = tgts;
          $('spell-hint4').textContent = `Куда воскресить: ${A().PIECE_NAME[entry.kind]}?`;
          $('spell-hint4').classList.remove('hidden'); $('btn-spell-cancel4').classList.remove('hidden');
        });
      }
    }
  }

  CW.clearSpell4 = clearSpell4;
  CW.onGrav4 = (dir) => {
    if (G.evSel && G.evSel.type === 'ev_gravity') A().send({ t: 'evcast4', arg: dir });
    clearSpell4();
  };
  CW.onSticker4 = (code) => {
    R.selected = null; R.hints = []; G.spellSel = null; G.reviveSel = null; G.sacSel = false; G.stickerSel = code;
    $('spell-hint4').textContent = 'Кликни любую клетку для стикера';
    $('spell-hint4').classList.remove('hidden'); $('btn-spell-cancel4').classList.remove('hidden');
  };
  CW.onSac4 = () => {
    if (!G.game || !G.snap) return;
    const tgts = G.snap.p.filter((x) => (x[5] || x[3]) === G.game.you && x[4] !== 'K').map((x) => [x[1], x[2]]);
    if (!tgts.length) { A().toast('Нет фигур для жертвы', true); return; }
    R.selected = null; R.hints = []; G.spellSel = null; G.reviveSel = null; G.stickerSel = null; G.sacSel = true;
    R.spellColor = '#ff453a'; R.spellTargets = tgts;
    $('spell-hint4').textContent = '🩸 Выбери свою фигуру для жертвы';
    $('spell-hint4').classList.remove('hidden'); $('btn-spell-cancel4').classList.remove('hidden');
  };
  $('btn-spell-cancel4').addEventListener('click', clearSpell4);
  $('btn-craft4').addEventListener('click', () => { CW.audio.unlock(); A().send({ t: 'craft4' }); });
  $('btn-evcraft4').addEventListener('click', () => { CW.audio.unlock(); A().send({ t: 'evcraft4' }); });
  $('btn-sticker4').addEventListener('click', () => { CW.audio.unlock(); CW.modalCtx = '4p'; $('sticker-pop').classList.toggle('hidden'); });
  $('btn-grave4').addEventListener('click', () => { CW.audio.unlock(); if (!G.game || !G.snap) return; CW.modalCtx = '4p'; G.lastGraveSig = ''; $('grave-modal').classList.remove('hidden'); updateSpells4(); });
  $('btn-tree4').addEventListener('click', () => { CW.audio.unlock(); if (!G.game || !G.snap) return; CW.modalCtx = '4p'; G.lastTreeSig = ''; $('tree-modal').classList.remove('hidden'); updateSpells4(); });
  $('btn-gift-soul').addEventListener('click', () => { CW.audio.unlock(); A().send({ t: 'gift4', kind: 'soul' }); });
  $('btn-gift-shield').addEventListener('click', () => { CW.audio.unlock(); A().send({ t: 'gift4', kind: 'shield' }); });

  function onRoom(m) {
    if (m.closed) { G.room = null; if (m.msg) A().toast(m.msg); if (A().S.screen === 'room4') A().show('menu'); return; }
    G.room = m; $('room4-code').textContent = m.code;
    $('room4-label').textContent = m.mode === 'field' ? 'Код лобби · Битва 2×2 (первые двое — союзники)' : m.teams ? 'Код лобби · 2×2 на кресте (первые двое — союзники)' : 'Код лобби · на 4 игрока';
    const box = $('room4-slots'); box.textContent = '';
    for (let i = 0; i < 4; i++) {
      const p = m.players[i], d = document.createElement('div'); d.className = 'slot';
      const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = p ? '#8fd14f' : 'rgba(255,255,255,.2)';
      const info = document.createElement('div'); const b = document.createElement('b');
      b.textContent = p ? p.nick + (p.rating ? ` (${p.rating})` : '') + (i === 0 ? ' · хост' : '') + (m.teams ? (i === 1 ? ' · союзник' : i >= 2 ? ' · соперник' : '') : '') : (m.teams ? (i === 1 ? '🤖 бот-союзник' : '🤖 бот-соперник') : '🤖 бот займёт место');
      if (!p) b.className = 'muted'; info.append(b); d.append(dot, info); box.append(d);
    }
    A().writeMut('mut-room4', 'tt-room4', m.mut, !m.host);
    $('btn-room4-start').disabled = !m.host; $('btn-room4-start').textContent = m.host ? 'Начать игру' : 'Ждём, пока хост начнёт…';
    $('levels4').style.display = m.host ? '' : 'none';
    if (A().S.screen !== 'game4') A().show('room4');
  }

  function seats() {
    const box = $('seats4'); box.textContent = '';
    for (const pl of G.game.players) {
      const d = document.createElement('div'); d.className = 'seat4' + (pl.color === G.game.you ? ' me' : ''); d.id = 'seat4-' + pl.color;
      if (G.game.teams) d.dataset.team = (G.game.mode === 'field' ? (pl.color === 'r' || pl.color === 'b') : (pl.color === 'r' || pl.color === 'y')) ? 'A' : 'B';
      d.style.setProperty('--c', CW.COL4[pl.color]);
      const b = document.createElement('b'); b.textContent = pl.nick;
      const t = document.createElement('span'); t.className = 'tm';
      const s = document.createElement('span'); s.className = 'muted st4'; s.textContent = pl.bot ? 'бот' : (pl.rating ? pl.rating : 'игрок');
      d.append(t, b, s); box.append(d);
    }
  }
  function onStart(m) {
    G.game = m; G.snap = null; G.lastHandSig = ''; G.lastEvSig = ''; G.lastTreeSig = ''; G.lastGraveSig = ''; CW.modalCtx = '4p';
    R.reset(m.you, m.mode); R.teams = !!m.teams; $('wrap4').classList.toggle('field', m.mode === 'field');
    seats(); A().resetVerdicts(); clearSpell4();
    $('tree-modal').classList.add('hidden'); $('grave-modal').classList.add('hidden');
    $('result4').classList.add('hidden'); A().show('game4'); CW.audio.play('click');
    const ally = m.mode === 'field' ? { r: 'b', b: 'r', y: 'g', g: 'y' }[m.you] : { r: 'y', y: 'r', b: 'g', g: 'b' }[m.you];
    A().toast(m.teams ? `Вы — ${CW.NAMES4[m.you].toLowerCase()}, союзник — ${CW.NAMES4[ally].toLowerCase()}. Союзников есть нельзя!` : 'Вы — ' + CW.NAMES4[m.you].toLowerCase() + '. Ваш цвет внизу доски.');
  }
  R.onRate = (m) => {
    const A_ = A(), mine = G.game && m.color === G.game.you, nm = CW.NAMES4[m.color];
    const fill = (id, who) => { const el = $(id); el.classList.remove('empty', 'fresh'); void el.offsetWidth; el.classList.add('fresh'); el.innerHTML = `<span class="sym s-${m.code}">${A_.SYM[m.code] || ''}</span><span class="txt"><span class="who"></span><b></b></span>`; el.querySelector('.who').textContent = who; el.querySelector('b').textContent = (A_.LABEL[m.code] || '') + (m.phrase ? ' — ' + m.phrase : ''); el.style.borderColor = CW.COL4[m.color]; };
    if (mine) fill('v4-me', 'Ваш ход'); fill('v4-last', mine ? 'Последний ход' : nm);
  };
  function onSnap(m) {
    if (!G.game) return; G.snap = m; R.applySnap(m);
    for (const pl of G.game.players) {
      const el = $('seat4-' + pl.color); if (!el) continue;
      el.classList.toggle('dead', !m.alive.includes(pl.color)); el.classList.toggle('turn', m.turn === pl.color && !m.over);
      el.querySelector('.tm').textContent = m.turn === pl.color && !m.over && m.tl != null ? m.tl + ' с' : '';
      const souls = (m.souls && m.souls[pl.color]) || 0, gr = (m.grave && m.grave[pl.color] && m.grave[pl.color].length) || 0, hc = (m.hc && m.hc[pl.color]) || 0, cm = (m.cm && m.cm[pl.color]) || 0;
      const evc = (m.evc && m.evc[pl.color]) || 0;
      el.querySelector('.st4').textContent = `🔮${souls} 🃏${hc} ⚰${gr}` + (evc ? ' 🌪' : '') + (cm >= 2 ? ` 🔥×${cm}` : '');
    }
    $('turn4').textContent = m.over ? '' : (m.turn === G.game.you ? 'Ваш ход' : 'Ходят ' + CW.NAMES4[m.turn].toLowerCase());
    if (R.selected) { const p = m.p.find((x) => x[1] === R.selected[0] && x[2] === R.selected[1] && (x[5] || x[3]) === G.game.you); if (!p || m.turn !== G.game.you) { R.selected = null; R.hints = []; } }
    if (G.sacSel) {
      const tgts = m.p.filter((x) => (x[5] || x[3]) === G.game.you && x[4] !== 'K').map((x) => [x[1], x[2]]);
      if (m.over || !tgts.length) clearSpell4(); else R.spellTargets = tgts;
    } else if (G.reviveSel) {
      const myG = (m.grave && m.grave[G.game.you]) || [], owned = new Set((m.upg && m.upg[G.game.you]) || []);
      if (m.over || !myG.some((x) => x.gid === G.reviveSel.gid)) clearSpell4(); else R.spellTargets = emptyCells4(G.game.you, owned.has('necro_2'));
    } else if (G.evSel) {
      if (m.turn !== G.game.you || m.over || !m.evCard || m.evCard.id !== G.evSel.id) clearSpell4();
      else if (G.evSel.type === 'ev_ufo') R.spellTargets = m.p.filter((x) => !sameTeam(x[3], G.game.you) && x[4] !== 'K').map((x) => [x[1], x[2]]);
    } else if (G.spellSel && (m.turn !== G.game.you || m.over || !(m.cards || []).some((c) => c.id === G.spellSel.id))) {
      clearSpell4();
    } else if (G.spellSel && G.spellSel.target !== 'row') {
      R.spellTargets = spellTargets4(G.spellSel);
    }
    updateSpells4();
  }
  function onClick(e) {
    CW.audio.unlock();
    const g = G.game, m = G.snap; if (!g || !m || m.over) return;
    const rect = $('board4').getBoundingClientRect();
    const sq = R.cell((e.clientX - rect.left) / rect.width * R.w, (e.clientY - rect.top) / rect.height * R.h); if (!sq) return;
    const [r, c] = sq;
    if (G.stickerSel) { A().send({ t: 'sticker4', r, c, code: G.stickerSel }); clearSpell4(); return; }
    if (G.sacSel) { if (R.spellTargets.some(([tr, tc]) => tr === r && tc === c)) A().send({ t: 'sacrifice4', pos: [r, c] }); clearSpell4(); return; }
    if (G.evSel) { if (G.evSel.target === 'row' || (G.evSel.target !== 'dir' && R.spellTargets.some(([tr, tc]) => tr === r && tc === c))) A().send({ t: 'evcast4', arg: [r, c] }); clearSpell4(); return; }
    if (G.reviveSel) { if (R.spellTargets.some(([tr, tc]) => tr === r && tc === c)) A().send({ t: 'revive4', gid: G.reviveSel.gid, to: [r, c] }); clearSpell4(); return; }
    if (G.spellSel) {
      if (G.spellSel.target === 'row' || R.spellTargets.some(([tr, tc]) => tr === r && tc === c)) A().send({ t: 'spell4', id: G.spellSel.id, to: [r, c] });
      clearSpell4(); return;
    }
    const own = m.p.find((x) => x[1] === r && x[2] === c && (x[5] || x[3]) === g.you);
    if (m.turn !== g.you) { if (own) A().toast('Сейчас ходит другой игрок'); return; }
    if (R.selected) {
      if (R.selected[0] === r && R.selected[1] === c) { R.selected = null; R.hints = []; return; }
      if (R.hints.some(([hr, hc]) => hr === r && hc === c)) { A().send({ t: 'move4', f: R.selected, to: [r, c] }); R.selected = null; R.hints = []; return; }
    }
    if (own) { if (m.z.some((z) => z[0] === r && z[1] === c)) { A().toast('Фигура заморожена ❄'); return; } R.selected = [r, c]; R.hints = []; A().send({ t: 'moves4', f: [r, c] }); CW.audio.play('click'); }
    else { R.selected = null; R.hints = []; }
  }
  $('board4').addEventListener('pointerdown', onClick);
  $('board4').addEventListener('pointermove', (e) => {
    const active = G.spellSel || G.evSel;
    if (!active || active.target !== 'row') { R.spellHoverRow = null; return; }
    const rect = $('board4').getBoundingClientRect();
    const sq = R.cell((e.clientX - rect.left) / rect.width * R.w, (e.clientY - rect.top) / rect.height * R.h);
    R.spellHoverRow = sq ? sq[0] : null;
  });
  $('board4').addEventListener('pointerleave', () => { R.spellHoverRow = null; });
  $('btn-resign4').addEventListener('click', () => { if (G.game && G.snap && !G.snap.over && confirm('Сдаться? Ваши фигуры исчезнут.')) A().send({ t: 'resign4' }); });

  function onEnd(m) {
    if (!G.game) return;
    clearSpell4(); $('tree-modal').classList.add('hidden'); $('grave-modal').classList.add('hidden');
    const A_ = m.mode === 'field' ? ['r', 'b'] : ['r', 'y'], same = (a, b) => m.teams ? (A_.includes(a) === A_.includes(b)) : a === b;
    const win = !!m.winner && same(m.winner, m.you);
    $('res4-title').textContent = win ? (m.teams ? 'Победа команды! 👑' : 'Победа! 👑') : (m.winner ? 'Вы проиграли' : 'Ничья');
    $('res4-title').className = 'res-title ' + (win ? 'win' : m.winner ? 'loss' : 'draw');
    $('res4-sub').textContent = REASON[m.reason] || '';
    const ol = $('res4-places'); ol.textContent = '';
    const byColor = {}; G.game.players.forEach((p) => (byColor[p.color] = p));
    (m.place || []).forEach((col) => { const li = document.createElement('li'); li.style.color = CW.COL4[col]; li.textContent = byColor[col].nick; if (col === m.you) li.className = 'me'; ol.append(li); });
    A().renderAwards('res4-awards', m.awards || []);
    CW.audio.play(win ? 'win' : 'lose');
    setTimeout(() => $('result4').classList.remove('hidden'), 900);
  }
  function back() { $('result4').classList.add('hidden'); $('tree-modal').classList.add('hidden'); $('grave-modal').classList.add('hidden'); clearSpell4(); G.game = null; G.snap = null; A().show(G.room ? 'room4' : 'menu'); }
  $('res4-menu').addEventListener('click', back);
  $('res4-again').addEventListener('click', () => {
    const hadRoom = !!G.room;
    const msg = { t: 'bot4', level: Number(A().store('cw_level')) || 2, mut: A().readMut('mut-menu', 'tt-menu') };
    if (G.lastMode === 'field') msg.mode = 'field'; else if (G.lastTeams) msg.teams = true;
    back(); if (!hadRoom) A().send(msg);
  });

  let last = performance.now();
  (function frame(now) { const dt = Math.min(0.05, (now - last) / 1000); last = now; if (A().S.screen === 'game4') { R.update(dt); R.draw(); } requestAnimationFrame(frame); })(last);

  CW.onMsg4 = function (m) {
    switch (m.t) {
      case 'room4': onRoom(m); return true;
      case 'start4': onStart(m); return true;
      case 'snap4': onSnap(m); return true;
      case 'hints4': if (R.selected && m.f && m.f[0] === R.selected[0] && m.f[1] === R.selected[1]) R.hints = m.to; return true;
      case 'end4': onEnd(m); return true;
      default: return false;
    }
  };
  window.__cw4 = { R, G };
})();

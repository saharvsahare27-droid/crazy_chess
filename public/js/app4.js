'use strict';
// Режим на четверых: лобби, игра, результат
(function () {
  const CW = window.CW, A = () => CW.app, $ = (id) => document.getElementById(id);
  const R = new CW.Renderer4($('board4'));
  R.onSound = (n) => CW.audio.play(n);
  const G = { room: null, game: null, snap: null, level: 2, rated: false };
  const REASON = { king: 'Остался один король', timeout: 'Не успели ходить', resign: 'Сдались', time: 'Время вышло — ничья', abandoned: 'Партия брошена' };

  function setLevelButtons(sel) {
    document.querySelectorAll(sel + ' button').forEach((b) => b.classList.toggle('on', Number(b.dataset.l) === G.level));
  }
  G.level = Number(A().store('cw_level4')) || 2;
  document.querySelectorAll('#levels4 button').forEach((b) => b.addEventListener('click', () => { G.level = Number(b.dataset.l); A().store('cw_level4', String(G.level)); setLevelButtons('#levels4'); }));
  setLevelButtons('#levels4');

  $('btn-four').addEventListener('click', () => { CW.audio.unlock(); A().send({ t: 'bot4', level: Number(A().store('cw_level')) || 2 }); });
  $('btn-create4').addEventListener('click', () => { CW.audio.unlock(); A().send({ t: 'create4' }); });
  $('btn-team').addEventListener('click', () => { CW.audio.unlock(); A().send({ t: 'bot4', mode: 'field', level: Number(A().store('cw_level')) || 2 }); });
  $('btn-team-cross').addEventListener('click', () => { CW.audio.unlock(); A().send({ t: 'bot4', teams: true, level: Number(A().store('cw_level')) || 2 }); });
  $('btn-create-team').addEventListener('click', () => { CW.audio.unlock(); A().send({ t: 'create4', mode: 'field' }); });
  $('btn-room4-start').addEventListener('click', () => A().send({ t: 'start4', level: G.level }));
  $('btn-room4-leave').addEventListener('click', () => { A().send({ t: 'leave' }); G.room = null; A().show('menu'); });
  $('btn-copy-code4').addEventListener('click', () => G.room && A().copy(G.room.code, 'Код скопирован'));
  $('btn-copy-link4').addEventListener('click', () => G.room && A().copy(location.origin + '/?room=' + G.room.code, 'Ссылка скопирована'));

  function onRoom(m) {
    if (m.closed) { G.room = null; if (m.msg) A().toast(m.msg); if (A().S.screen === 'room4') A().show('menu'); return; }
    G.room = m; $('room4-code').textContent = m.code;
    $('room4-label').textContent = m.mode === 'field' ? 'Код лобби · Битва 2×2 (первые двое — союзники)' : m.teams ? 'Код лобби · 2×2 на кресте (первые двое — союзники)' : 'Код лобби · на 4 игрока';
    const box = $('room4-slots'); box.textContent = '';
    const cols = ['#ff6b5a', '#5a8dff', '#ffd23c', '#6bd44f'];
    for (let i = 0; i < 4; i++) {
      const p = m.players[i], d = document.createElement('div'); d.className = 'slot';
      const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = p ? '#8fd14f' : 'rgba(255,255,255,.2)';
      const info = document.createElement('div'); const b = document.createElement('b'); b.textContent = p ? p.nick + (p.rating ? ` (${p.rating})` : '') + (i === 0 ? ' · хост' : '') + (m.teams ? (i === 1 ? ' · союзник' : i >= 2 ? ' · соперник' : '') : '') : (m.teams ? (i === 1 ? '🤖 бот-союзник' : '🤖 бот-соперник') : '🤖 бот займёт место');
      if (!p) b.className = 'muted'; info.append(b); d.append(dot, info); box.append(d);
    }
    $('btn-room4-start').disabled = !m.host; $('btn-room4-start').textContent = m.host ? 'Начать игру' : 'Ждём, пока хост начнёт…';
    $('levels4').style.display = m.host ? '' : 'none';
    if (A().S.screen !== 'game4') A().show('room4');
  }

  function seats() {
    const box = $('seats4'); box.textContent = '';
    for (const pl of G.game.players) {
      const d = document.createElement('div'); d.className = 'seat4' + (pl.color === G.game.you ? ' me' : ''); d.id = 'seat4-' + pl.color; if (G.game.teams) d.dataset.team = (G.game.mode === 'field' ? (pl.color === 'r' || pl.color === 'b') : (pl.color === 'r' || pl.color === 'y')) ? 'A' : 'B'; d.style.setProperty('--c', CW.COL4[pl.color]);
      const b = document.createElement('b'); b.textContent = pl.nick; const t = document.createElement('span'); t.className = 'tm';
      const s = document.createElement('span'); s.className = 'muted'; s.textContent = pl.bot ? 'бот' : (pl.rating ? pl.rating : 'игрок');
      d.append(t, b, s); box.append(d);
    }
  }
  function onStart(m) {
    G.game = m; G.snap = null; G.sel = null; R.reset(m.you, m.mode); R.teams = !!m.teams; $('wrap4').classList.toggle('field', m.mode === 'field'); seats(); A().resetVerdicts();
    $('result4').classList.add('hidden'); A().show('game4'); requestAnimationFrame(() => {}); CW.audio.play('click');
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
    }
    $('turn4').textContent = m.over ? '' : (m.turn === G.game.you ? 'Ваш ход' : 'Ходят ' + CW.NAMES4[m.turn].toLowerCase());
    if (R.selected) { const p = m.p.find((x) => x[1] === R.selected[0] && x[2] === R.selected[1] && (x[5] || x[3]) === G.game.you); if (!p || m.turn !== G.game.you) { R.selected = null; R.hints = []; } }
  }
  function onClick(e) {
    CW.audio.unlock();
    const g = G.game, m = G.snap; if (!g || !m || m.over) return;
    const rect = $('board4').getBoundingClientRect();
    const sq = R.cell((e.clientX - rect.left) / rect.width * R.w, (e.clientY - rect.top) / rect.height * R.h); if (!sq) return;
    const [r, c] = sq, own = m.p.find((x) => x[1] === r && x[2] === c && (x[5] || x[3]) === g.you);
    if (m.turn !== g.you) { if (own) A().toast('Сейчас ходит другой игрок'); return; }
    if (R.selected) {
      if (R.selected[0] === r && R.selected[1] === c) { R.selected = null; R.hints = []; return; }
      if (R.hints.some(([hr, hc]) => hr === r && hc === c)) { A().send({ t: 'move4', f: R.selected, to: [r, c] }); R.selected = null; R.hints = []; return; }
    }
    if (own) { if (m.z.some((z) => z[0] === r && z[1] === c)) { A().toast('Фигура заморожена ❄'); return; } R.selected = [r, c]; R.hints = []; A().send({ t: 'moves4', f: [r, c] }); CW.audio.play('click'); }
    else { R.selected = null; R.hints = []; }
  }
  $('board4').addEventListener('pointerdown', onClick);
  $('btn-resign4').addEventListener('click', () => { if (G.game && G.snap && !G.snap.over && confirm('Сдаться? Ваши фигуры исчезнут.')) A().send({ t: 'resign4' }); });

  function onEnd(m) {
    if (!G.game) return;
    const A_ = m.mode === 'field' ? ['r', 'b'] : ['r', 'y'], same = (a, b) => m.teams ? (A_.includes(a) === A_.includes(b)) : a === b;
    const win = !!m.winner && same(m.winner, m.you);
    $('res4-title').textContent = win ? (m.teams ? 'Победа команды! 👑' : 'Победа! 👑') : (m.winner ? 'Вы проиграли' : 'Ничья'); $('res4-title').className = 'res-title ' + (win ? 'win' : m.winner ? 'loss' : 'draw');
    $('res4-sub').textContent = REASON[m.reason] || '';
    const ol = $('res4-places'); ol.textContent = '';
    const byColor = {}; G.game.players.forEach((p) => (byColor[p.color] = p));
    (m.place || []).forEach((col) => { const li = document.createElement('li'); li.style.color = CW.COL4[col]; li.textContent = byColor[col].nick; if (col === m.you) li.className = 'me'; ol.append(li); });
    CW.audio.play(win ? 'win' : 'lose');
    setTimeout(() => $('result4').classList.remove('hidden'), 900);
  }
  function back() { $('result4').classList.add('hidden'); const wasRoom = G.room; G.game = null; G.snap = null; A().show(G.room ? 'room4' : 'menu'); void wasRoom; }
  $('res4-menu').addEventListener('click', back);
  $('res4-again').addEventListener('click', () => { const hadRoom = !!G.room; back(); if (!hadRoom) A().send({ t: 'bot4', level: Number(A().store('cw_level')) || 2 }); });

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

'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const CWr = window.CW;
  const S = { ws: null, user: null, token: null, room: null, game: null, snap: null, screen: null,
    reconnectDelay: 500, authTab: 'login', queueT0: 0, deferred: [], resultOpen: false, expectStart: 0, wantAuth: null, lastMode: 'ranked' };
  const SCREENS = ['auth', 'menu', 'queue', 'room', 'top', 'game', 'room4', 'game4'];
  const REASONS = {
    king: 'Король пал', resign: 'Соперник сдался', timeout: 'Три пропуска хода подряд', disconnect: 'Соперник отключился',
    time: 'Ничья по времени', stalemate: 'Пат — остались только короли', abandoned: 'Партия брошена', draw: 'Ничья',
  };
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* ignore */ } return null; };
  const sstore = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { /* ignore */ } return null; };

  function show(name) {
    S.screen = name;
    for (const s of SCREENS) $('screen-' + s).classList.toggle('hidden', s !== name);
    if (name === 'game') requestAnimationFrame(() => renderer.resize());
  }
  let toastTimer = 0;
  function toast(msg, err) {
    const t = $('toast'); t.textContent = msg; t.classList.toggle('err', !!err); t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 3500);
  }

  // ---------- сеть ----------
  function send(o) { if (S.ws && S.ws.readyState === 1) { S.ws.send(JSON.stringify(o)); return true; } return false; }
  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(proto + '://' + location.host + '/ws');
    S.ws = ws;
    ws.onopen = () => {
      S.reconnectDelay = 500; $('netbanner').classList.add('hidden');
      const tok = store('cw_token') || sstore('cw_gtoken');
      if (tok) send({ t: 'auth', token: tok }); else if (!S.user) show('auth');
      clearInterval(S.pinger); S.pinger = setInterval(() => send({ t: 'ping' }), 20000);
    };
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } onMsg(m); };
    ws.onclose = () => {
      clearInterval(S.pinger);
      if (S.ws !== ws) return;
      $('netbanner').classList.remove('hidden');
      setTimeout(connect, S.reconnectDelay); S.reconnectDelay = Math.min(S.reconnectDelay * 1.7, 8000);
    };
  }

  function onMsg(m) {
    switch (m.t) {
      case 'authed': return onAuthed(m);
      case 'authfail':
        if (store('cw_token') && !S.user) { store('cw_token', null); }
        if (sstore('cw_gtoken') && !S.user) { sstore('cw_gtoken', null); }
        $('auth-msg').textContent = S.user ? '' : (m.msg && !/токен|сесс/i.test(m.msg) ? m.msg : '');
        $('auth-submit').disabled = false;
        if (!S.user) show('auth');
        return;
      case 'loggedout': S.user = null; S.game = null; S.room = null; updateChip(); show('auth'); return;
      case 'error': toast(m.msg || 'Ошибка', true); $('auth-submit').disabled = false; if (S.screen === 'queue') show('menu'); return;
      case 'queued': S.queueT0 = Date.now(); show('queue'); return;
      case 'unqueued': if (S.screen === 'queue') show('menu'); return;
      case 'room': return defer(m, onRoom);
      case 'start': return onStart(m);
      case 'snap': return onSnap(m);
      case 'end': return onEnd(m);
      case 'top': return onTop(m);
      case 'profile': S.user = m.user || S.user; updateChip(); renderMenu(m.recent || []); return;
      default: return window.CW.onMsg4 ? window.CW.onMsg4(m) : undefined;
    }
  }
  function defer(m, fn) { if (S.resultOpen) S.deferred.push([fn, m]); else fn(m); }

  // ---------- авторизация ----------
  function onAuthed(m) {
    S.user = m.user; S.token = m.token;
    if (m.user.guest) { sstore('cw_gtoken', m.token); store('cw_token', null); } else { store('cw_token', m.token); sstore('cw_gtoken', null); }
    $('auth-submit').disabled = false; $('auth-msg').textContent = '';
    updateChip();
    const q = new URLSearchParams(location.search).get('room');
    if (q && /^[A-Za-z0-9]{4}$/.test(q) && !S.joinedFromLink) {
      S.joinedFromLink = true; history.replaceState(null, '', location.pathname);
      send({ t: 'join', code: q.toUpperCase() });
    }
    if (S.screen === 'auth' || S.screen === null) show('menu');
    send({ t: 'profile' });
    if (S.screen === 'menu') renderMenu([]);
  }
  function updateChip() {
    const u = S.user, chip = $('userchip');
    chip.classList.toggle('hidden', !u);
    if (u) { $('uc-nick').textContent = u.nick; $('uc-rating').textContent = u.guest ? 'гость' : u.rating; }
  }
  function renderMenu(recent) {
    const u = S.user; if (!u) return;
    $('m-rating').textContent = u.guest ? '—' : u.rating;
    $('m-stats').textContent = u.guest ? 'Гостям рейтинг не начисляется' : `${u.wins} побед · ${u.losses} поражений · ${u.draws} ничьих`;
    $('btn-ranked').disabled = !!u.guest; $('btn-logout').textContent = u.guest ? 'Войти / регистрация' : 'Выйти из аккаунта';
    $('guest-hint').classList.toggle('hidden', !u.guest);
    $('recent-card').classList.toggle('hidden', !!u.guest);
    const box = $('recent'); box.textContent = '';
    if (!recent.length) { box.textContent = 'Пока нет партий.'; return; }
    for (const g of recent) {
      const meW = g.w === u.nick, opp = meW ? g.b : g.w;
      const res = g.winner === 'd' || !g.winner ? 'draw' : ((g.winner === 'w') === meW ? 'win' : 'loss');
      const d = meW ? g.dw : -g.dw;
      const row = document.createElement('div'); row.className = 'recent-row';
      const a = document.createElement('span'); a.textContent = 'против ' + opp;
      const b = document.createElement('span'); b.className = res === 'draw' ? 'muted' : res;
      b.textContent = (res === 'win' ? 'Победа' : res === 'loss' ? 'Поражение' : 'Ничья') + (d ? ` (${d > 0 ? '+' : ''}${d})` : '');
      row.append(a, b); box.append(row);
    }
  }
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
    S.authTab = b.dataset.tab;
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
    $('auth-submit').textContent = S.authTab === 'login' ? 'Войти' : 'Создать аккаунт';
    $('auth-pass').autocomplete = S.authTab === 'login' ? 'current-password' : 'new-password';
    $('auth-msg').textContent = '';
  }));
  $('auth-form').addEventListener('submit', (e) => {
    e.preventDefault(); CWr.audio.unlock();
    const nick = $('auth-nick').value.trim(), pass = $('auth-pass').value;
    if (!nick || !pass) { $('auth-msg').textContent = 'Введите ник и пароль.'; return; }
    $('auth-submit').disabled = true;
    if (!send({ t: S.authTab, nick, pass })) { $('auth-submit').disabled = false; $('auth-msg').textContent = 'Нет связи с сервером.'; }
  });
  $('btn-guest').addEventListener('click', () => {
    CWr.audio.unlock();
    const nick = $('auth-nick').value.trim() || ('Гость' + Math.floor(100 + Math.random() * 900));
    send({ t: 'guest', nick });
  });
  $('btn-logout').addEventListener('click', () => {
    if (S.user && S.user.guest) { send({ t: 'logout' }); sstore('cw_gtoken', null); return; }
    send({ t: 'logout' }); store('cw_token', null);
  });
  $('link-register').addEventListener('click', (e) => { e.preventDefault(); $('btn-logout').click(); });
  $('userchip').addEventListener('click', () => { if (S.screen === 'menu') send({ t: 'profile' }); else if (!S.game) show('menu'); });

  // ---------- меню ----------
  $('btn-ranked').addEventListener('click', () => { CWr.audio.unlock(); S.lastMode = 'ranked'; send({ t: 'queue' }); });
  S.level = Number(store('cw_level')) || 2;
  const markLevel = () => document.querySelectorAll('#levels button').forEach((b) => b.classList.toggle('on', Number(b.dataset.l) === S.level));
  document.querySelectorAll('#levels button').forEach((b) => b.addEventListener('click', () => { S.level = Number(b.dataset.l); store('cw_level', String(S.level)); markLevel(); }));
  markLevel();
  $('btn-bot').addEventListener('click', () => { CWr.audio.unlock(); S.lastMode = 'bot'; send({ t: 'bot', level: S.level }); });
  $('btn-create').addEventListener('click', () => { CWr.audio.unlock(); send({ t: 'create' }); });
  $('btn-join').addEventListener('click', joinByCode);
  $('join-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinByCode(); });
  function joinByCode() {
    CWr.audio.unlock();
    const code = $('join-code').value.trim().toUpperCase();
    if (code.length !== 4) { toast('Код состоит из 4 символов.', true); return; }
    send({ t: 'join', code });
  }
  $('btn-top').addEventListener('click', () => { send({ t: 'top' }); show('top'); });
  $('btn-top-back').addEventListener('click', () => show('menu'));
  $('btn-unqueue').addEventListener('click', () => send({ t: 'unqueue' }));
  setInterval(() => {
    if (S.screen !== 'queue') return;
    const s = Math.floor((Date.now() - S.queueT0) / 1000);
    $('q-time').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }, 500);

  function onTop(m) {
    const tb = $('top-table').querySelector('tbody'); tb.textContent = '';
    (m.list || []).forEach((u, i) => {
      const tr = document.createElement('tr'); if (S.user && u.nick === S.user.nick) tr.className = 'me';
      const cells = [i + 1, u.nick, u.rating, u.wins, u.losses, u.draws];
      cells.forEach((v, k) => { const td = document.createElement('td'); td.textContent = v; if (k === 2) td.className = 'r'; tr.append(td); });
      tb.append(tr);
    });
    if (!m.list || !m.list.length) { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 6; td.className = 'muted'; td.textContent = 'Пока никто не сыграл.'; tr.append(td); tb.append(tr); }
  }

  // ---------- лобби ----------
  function drawMini(cv, color) {
    const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, cv.width, cv.height);
    CWr.drawPiece(ctx, 'K', color, cv.width / 2, cv.height / 2, cv.width * 0.9, { shadow: false });
  }
  function onRoom(m) {
    if (m.closed) {
      S.room = null; if (m.msg) toast(m.msg);
      if (S.screen === 'room') show('menu');
      return;
    }
    S.room = m;
    $('room-code').textContent = m.code;
    $('slot-host').textContent = m.host ? m.host.nick + (m.host.rating ? ` (${m.host.rating})` : '') : '—';
    $('slot-guest').textContent = m.guest ? m.guest.nick + (m.guest.rating ? ` (${m.guest.rating})` : '') : 'ждём друга…';
    const tag = $('slot-ready'); tag.textContent = m.guest ? (m.ready ? 'готов' : 'не готов') : ''; tag.className = 'tag ' + (m.ready ? 'ok' : 'warn');
    const btn = $('btn-room-main');
    if (m.you === 'host') { btn.textContent = 'Начать игру'; btn.disabled = !(m.guest && m.ready); if (m.guest && !m.ready) btn.textContent = 'Ждём готовности друга…'; if (!m.guest) btn.textContent = 'Ждём друга…'; }
    else { btn.disabled = false; btn.textContent = m.ready ? 'Отменить готовность' : 'Я готов'; }
    drawMini($('mini-w'), 'w'); drawMini($('mini-b'), 'b');
    if (S.screen !== 'game') show('room');
  }
  $('btn-room-main').addEventListener('click', () => {
    if (!S.room) return;
    if (S.room.you === 'host') send({ t: 'start' }); else send({ t: 'ready', v: !S.room.ready });
  });
  $('btn-room-leave').addEventListener('click', () => { send({ t: 'leave' }); S.room = null; show('menu'); });
  const copy = (txt, msg) => {
    const done = () => toast(msg);
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(done, () => fallbackCopy(txt, done)); else fallbackCopy(txt, done);
  };
  function fallbackCopy(txt, done) { const ta = document.createElement('textarea'); ta.value = txt; document.body.append(ta); ta.select(); try { document.execCommand('copy'); } catch (e) { /* ignore */ } ta.remove(); done(); }
  $('btn-copy-code').addEventListener('click', () => S.room && copy(S.room.code, 'Код скопирован'));
  $('btn-copy-link').addEventListener('click', () => S.room && copy(location.origin + '/?room=' + S.room.code, 'Ссылка скопирована'));

  // ---------- игра ----------
  const renderer = new CWr.Renderer($('board'));
  renderer.onSound = (n) => CWr.audio.play(n);
  window.addEventListener('resize', () => renderer.resize());
  window.__cw = { S, renderer };
  window.CW.app = { get verdict() { return verdict; }, get resetVerdicts() { return resetVerdicts; }, get LABEL() { return LABEL; }, get SYM() { return SYM; }, S, show, send, toast, store, $, copy: (t, m) => copy(t, m), updateChip };

  const SYM = { brilliant: '!!', great: '!', best: '★', good: '✓', inaccuracy: '?!', mistake: '?', blunder: '??' };
  const ACC = { brilliant: 100, great: 100, best: 100, good: 92, inaccuracy: 60, mistake: 30, blunder: 0 };
  const LABEL = { brilliant: 'Блестящий ход', great: 'Отличный ход', best: 'Лучший ход', good: 'Нормальный ход', inaccuracy: 'Неточность', mistake: 'Ошибка', blunder: 'Зевок' };
  const sqName = (r, c) => 'abcdefgh'[c] + (8 - r);
  function addMove(m) {
    const g = S.game; if (!g) return;
    (g.rates = g.rates || []).push(m);
    const box = $('movelist'), n = g.rates.length;
    box.querySelectorAll('.new').forEach((x) => x.classList.remove('new'));
    const d = document.createElement('div'); d.className = 'mv new ' + m.color; d.title = LABEL[m.code] || '';
    const num = document.createElement('span'); num.className = 'muted'; num.textContent = n + '.';
    const tx = document.createElement('span'); tx.textContent = (m.kind === 'P' ? '' : m.kind) + sqName(m.fr, m.fc) + (m.cap ? '×' : '–') + sqName(m.tr, m.tc);
    const sy = document.createElement('span'); sy.className = 'sym s-' + m.code; sy.textContent = SYM[m.code] || '';
    d.append(num, tx, sy);
    if (m.phrase) { const ph = document.createElement('span'); ph.className = 'ph'; ph.textContent = m.phrase; d.append(ph); }
    box.append(d); box.scrollLeft = box.scrollWidth;
    while (box.children.length > 60) box.removeChild(box.firstChild);
  }
  function verdict(box, who, m) {
    const el = $(box); el.classList.remove('empty', 'fresh'); void el.offsetWidth; el.classList.add('fresh');
    el.innerHTML = `<span class="sym s-${m.code}">${SYM[m.code] || ''}</span><span class="txt"><span class="who"></span><b></b></span>`;
    el.querySelector('.who').textContent = who; el.querySelector('b').textContent = (LABEL[m.code] || '') + (m.phrase ? ' — ' + m.phrase : '');
  }
  function resetVerdicts() { for (const id of ['v-me', 'v-opp', 'v4-me', 'v4-last']) { const e = $(id); e.className = 'vchip empty'; e.textContent = 'Оценка хода появится здесь'; } }
  resetVerdicts();
  renderer.onRate = (m) => { addMove(m); const mine = S.game && m.color === S.game.you; verdict(mine ? 'v-me' : 'v-opp', mine ? 'Ваш ход' : 'Ход соперника', m); };
  function accuracy(color) {
    const l = ((S.game && S.game.rates) || []).filter((x) => x.color === color);
    return l.length ? Math.round(l.reduce((a, x) => a + (ACC[x.code] ?? 80), 0) / l.length) : null;
  }

  function setBars() {
    const g = S.game; if (!g) return;
    const me = g.you, opp = me === 'w' ? 'b' : 'w';
    const info = (c) => (c === 'w' ? g.white : g.black);
    const fill = (pre, c) => {
      const i = info(c);
      $(pre + '-name').textContent = i.nick;
      $(pre + '-rating').textContent = i.rating && !i.bot ? i.rating : '';
      drawMini($('av-' + (pre === 'me' ? 'me' : 'opp')), c);
    };
    fill('me', me); fill('opp', opp);
    $('game-tag').textContent = g.ranked ? 'Рейтинговая' : (g.mode === 'bot' ? 'С компьютером' : 'Дружеская');
    $('game-tag').className = 'tag ' + (g.ranked ? 'warn' : '');
  }
  function onStart(m) {
    S.game = m; S.snap = null; S.deferred = []; hideResult(); S.room = null; m.rates = []; $('movelist').textContent = ''; resetVerdicts();
    renderer.reset(m.you); setBars(); show('game');
    $('board-hint').classList.remove('hidden'); $('board-hint').textContent = m.you === 'w' ? 'Вы белые — ходите первыми' : 'Вы чёрные';
    setTimeout(() => $('board-hint').classList.add('hidden'), 3500);
    renderer.mode = 'board'; CWr.audio.play('click');
  }
  function onSnap(m) {
    if (!S.game) return;
    S.snap = m; renderer.applySnap(m);
    if (renderer.selected) {
      const p = m.p.find((x) => x[1] === renderer.selected[0] && x[2] === renderer.selected[1] && x[3] === S.game.you);
      if (!p || m.turn !== S.game.you) clearSel(); else refreshHints();
    }
    updateTurn();
  }
  function updateTurn() {
    const g = S.game, m = S.snap; if (!g || !m) return;
    const mine = m.turn === g.you;
    $('turn-info').textContent = m.over ? '' : (mine ? 'Ваш ход' : 'Ход соперника');
    $('bar-me').classList.toggle('turn', mine && !m.over); $('bar-opp').classList.toggle('turn', !mine && !m.over);
    const fmt = (t) => (t == null ? '' : Math.max(0, Math.ceil(t)) + ' с');
    const set = (id, v, on) => { const el = $(id); el.textContent = on ? fmt(v) : ''; el.classList.toggle('low', on && v != null && v <= 5); };
    set('me-timer', m.tl, mine && !m.over); set('opp-timer', m.tl, !mine && !m.over);
  }
  function clearSel() { renderer.selected = null; renderer.hints = []; }
  function pieces() { return S.snap ? S.snap.p.map(([id, r, c, color, kind]) => ({ id, r, c, color, kind })) : []; }
  function refreshHints() {
    const [r, c] = renderer.selected;
    const obst = S.snap.o.map(([rr, cc]) => ({ r: rr, c: cc }));
    renderer.hints = renderer.frozen.some((f) => f.r === r && f.c === c) ? [] : CWr.legalMoves(pieces(), obst, r, c);
  }
  function boardClick(e) {
    CWr.audio.unlock();
    const g = S.game, m = S.snap; if (!g || !m || m.over || renderer.mode !== 'board') return;
    const rect = $('board').getBoundingClientRect();
    const sq = renderer.squareAt((e.clientX - rect.left) / rect.width * CWr.W, (e.clientY - rect.top) / rect.height * CWr.W);
    if (!sq) return;
    const [r, c] = sq;
    const own = m.p.find((x) => x[1] === r && x[2] === c && x[3] === g.you);
    if (m.turn !== g.you) { if (own) toast('Сейчас ход соперника'); return; }
    if (renderer.selected) {
      const [sr, sc] = renderer.selected;
      if (sr === r && sc === c) { clearSel(); return; }
      if (renderer.hints.some(([hr, hc]) => hr === r && hc === c)) {
        send({ t: 'move', f: [sr, sc], to: [r, c] }); clearSel(); return;
      }
    }
    if (own && renderer.frozen.some((f) => f.r === r && f.c === c)) { toast('Фигура заморожена ❄'); return; }
    if (own) { renderer.selected = [r, c]; refreshHints(); CWr.audio.play('click'); } else clearSel();
  }
  $('board').addEventListener('pointerdown', boardClick);
  $('btn-resign').addEventListener('click', () => {
    if (S.game && S.snap && !S.snap.over && confirm('Сдаться?')) send({ t: 'resign' });
  });

  // ---------- конец игры ----------
  function onEnd(m) {
    if (!S.game) return;
    const res = !m.winner || m.winner === 'd' ? 'draw' : (m.winner === m.you ? 'win' : 'loss');
    const show1 = () => showResult(res, m);
    S.resultOpen = true; clearSel();
    if (m.reason === 'king' && res !== 'draw') {
      let done = false; const fin = () => { if (done) return; done = true; renderer.mode = 'board'; $('board').removeEventListener('pointerdown', skip, true); show1(); };
      const skip = (e) => { e.stopPropagation(); renderer.onSceneDone = null; fin(); };
      $('board').addEventListener('pointerdown', skip, true);
      renderer.startScene(m.winner, fin);
    } else show1();
    CWr.audio.play(res === 'win' ? 'win' : res === 'loss' ? 'lose' : 'click');
  }
  function showResult(res, m) {
    $('res-title').textContent = res === 'win' ? 'Победа!' : res === 'loss' ? 'Поражение' : 'Ничья';
    $('res-title').className = 'res-title ' + res;
    $('res-sub').textContent = REASONS[m.reason] || '';
    const rr = $('res-rating');
    if (m.ranked && m.delta != null) rr.innerHTML = `${m.delta > 0 ? '+' : ''}${m.delta} <small>→ ${m.rating}</small>`; else rr.textContent = '';
    const friendly = S.game && S.game.mode !== 'bot' && !S.game.ranked;
    const a1 = accuracy(S.game ? S.game.you : 'w'), a2 = accuracy(S.game ? (S.game.you === 'w' ? 'b' : 'w') : 'b');
    $('res-acc').innerHTML = a1 == null ? '' : `<span>Ваша точность <b>${a1}%</b></span><span>Соперник <b>${a2 == null ? '—' : a2 + '%'}</b></span>`;
    $('res-again').classList.toggle('hidden', !!friendly);
    $('res-again').textContent = S.game && S.game.mode === 'bot' ? 'Ещё раз' : 'Новый соперник';
    $('result').classList.remove('hidden');
    if (m.ranked && S.user && !S.user.guest) { S.user.rating = m.rating; updateChip(); }
  }
  function hideResult() {
    $('result').classList.add('hidden'); S.resultOpen = false;
    const q = S.deferred; S.deferred = []; for (const [fn, m] of q) fn(m);
  }
  function backToMenu() { const g = S.game; S.game = null; S.snap = null; hideResult(); if (S.screen === 'game') show(S.room ? 'room' : 'menu'); send({ t: 'profile' }); return g; }
  $('res-menu').addEventListener('click', () => { S.room ? 0 : 0; backToMenu(); });
  $('res-again').addEventListener('click', () => {
    const g = backToMenu();
    if (!g) return;
    if (g.mode === 'bot') send({ t: 'bot', level: S.level });
    else if (g.ranked) send({ t: 'queue' });
  });
  $('btn-mute').addEventListener('click', () => { const m = CWr.audio.toggle(); $('btn-mute').textContent = m ? '🔇' : '🔊'; });
  $('btn-mute').textContent = CWr.audio.muted ? '🔇' : '🔊';

  // ---------- цикл ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (S.screen === 'game') { renderer.update(dt); renderer.draw(); }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  document.addEventListener('pointerdown', () => CWr.audio.unlock(), { once: true });

  show('auth'); connect();
})();

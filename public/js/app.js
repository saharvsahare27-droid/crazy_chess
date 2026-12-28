'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const CWr = window.CW;
  const S = { ws: null, user: null, token: null, room: null, game: null, snap: null, screen: null,
    reconnectDelay: 500, authTab: 'login', queueT0: 0, deferred: [], resultOpen: false, expectStart: 0, wantAuth: null, lastMode: 'ranked',
    spellSel: null, evSel: null, reviveSel: null, sacSel: false, stickerSel: null, lastHandSig: '', lastEvSig: '', lastTreeSig: '', lastGraveSig: '' };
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
      case 'loggedout': S.user = null; S.game = null; S.room = null; $('tree-modal').classList.add('hidden'); $('grave-modal').classList.add('hidden'); $('sticker-pop').classList.add('hidden'); $('grav-pop').classList.add('hidden'); clearSpell(); updateChip(); show('auth'); return;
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
  const readMut = (boxId, ttId) => {
    const out = { turnTime: Number($(ttId).value) || 30 };
    $(boxId).querySelectorAll('input[data-m]').forEach((el) => { out[el.dataset.m] = !!el.checked; });
    return out;
  };
  const writeMut = (boxId, ttId, mut, disabled) => {
    const m = mut || {};
    $(boxId).querySelectorAll('input[data-m]').forEach((el) => { el.checked = !!m[el.dataset.m]; el.disabled = !!disabled; });
    $(ttId).value = String(m.turnTime || 30); $(ttId).disabled = !!disabled;
  };
  const bindMut = (boxId, ttId, onChange) => {
    $(boxId).querySelectorAll('input[data-m]').forEach((el) => el.addEventListener('change', () => onChange(readMut(boxId, ttId))));
    $(ttId).addEventListener('change', () => onChange(readMut(boxId, ttId)));
  };
  try { const sm = JSON.parse(store('cw_mut') || 'null'); if (sm) writeMut('mut-menu', 'tt-menu', sm, false); } catch (e) { /* ignore */ }
  bindMut('mut-menu', 'tt-menu', (m) => store('cw_mut', JSON.stringify(m)));
  bindMut('mut-room', 'tt-room', (m) => { if (S.room && S.room.you === 'host') send({ t: 'mut', mut: m }); });
  $('btn-bot').addEventListener('click', () => { CWr.audio.unlock(); S.lastMode = 'bot'; send({ t: 'bot', level: S.level, mut: readMut('mut-menu', 'tt-menu') }); });
  $('btn-create').addEventListener('click', () => { CWr.audio.unlock(); send({ t: 'create', mut: readMut('mut-menu', 'tt-menu') }); });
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
    writeMut('mut-room', 'tt-room', m.mut, m.you !== 'host');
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
  window.CW.app = {
    get verdict() { return verdict; }, get resetVerdicts() { return resetVerdicts; },
    get LABEL() { return LABEL; }, get SYM() { return SYM; },
    get SPELL_UI() { return SPELL_UI; }, get EV_UI() { return EV_UI; }, get TREE_UI() { return TREE_UI; },
    get PIECE_ICON() { return PIECE_ICON; }, get PIECE_NAME() { return PIECE_NAME; },
    readMut: (bid, tid) => readMut(bid, tid), writeMut: (bid, tid, m, dis) => writeMut(bid, tid, m, dis), bindMut: (bid, tid, fn) => bindMut(bid, tid, fn),
    renderTreeInto: (souls, owned, over, branches, onBuy) => renderTree(souls, owned, over, branches, onBuy),
    renderGraveInto: (souls, myG, oppG, costs, anyRow, over, onPick, ruleText) => renderGrave(souls, myG, oppG, costs, anyRow, over, onPick, ruleText),
    renderAwards: (id, list) => renderAwards(id, list),
    S, show, send, toast, store, $, copy: (t, m) => copy(t, m), updateChip
  };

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

  // ---------- карты заклинаний, крафт, кладбище, жертва, стикеры, дерево ----------
  const PIECE_ICON = { P: '♟', N: '♞', B: '♝', R: '♜', Q: '♛', K: '♚' };
  const PIECE_NAME = { P: 'Пешка', N: 'Конь', B: 'Слон', R: 'Ладья', Q: 'Ферзь', K: 'Король' };
  const SPELL_UI = {
    meteor: { icon: '☄', name: 'Метеорит', desc: 'Удар по врагу', tag: 'враг', col: '#ff5a3c' },
    bolt: { icon: '⚡', name: 'Молния', desc: 'Удар + цепь', tag: 'враг', col: '#7aa8ff' },
    freeze: { icon: '❄', name: 'Заморозка', desc: 'Сковать фигуру', tag: 'враг', col: '#7ce0ff' },
    shield: { icon: '🛡', name: 'Щит', desc: 'Защита фигуры', tag: 'своя', col: '#6ee7ff' },
    mine: { icon: '💣', name: 'Мина', desc: 'На пустую клетку', tag: 'клетка', col: '#ff9f43' },
    evolve: { icon: '🧬', name: 'Эволюция', desc: 'Улучшить фигуру', tag: 'своя', col: '#8fd14f' },
    paradrop: { icon: '🪂', name: 'Десант', desc: 'Пешка / конь', tag: 'своя пол.', col: '#ffd23c' },
    defect: { icon: '🕵', name: 'Подкуп', desc: 'Переманить врага', tag: 'враг', col: '#c58bff' },
    portal: { icon: '🌀', name: 'Портал', desc: 'Смена 2 фигур', tag: 'сразу', col: '#a064ff' },
    timewarp: { icon: '⏳', name: 'Время', desc: 'Ход ещё раз', tag: 'сразу', col: '#5ad1ff' },
    resurrect: { icon: '⚰', name: 'Воскрешение', desc: 'Вернуть лучшую павшую', tag: 'клетка', col: '#5affa0' },
    car: { icon: '🚗', name: 'Болид', desc: 'Сносит врагов в ряду', tag: 'ряд', col: '#ff8a5c' },
    corgi: { icon: '🐕', name: 'Корги', desc: 'Ест вражеских пешек', tag: 'ряд', col: '#ffb347' },
    wall: { icon: '🧱', name: 'Стена', desc: 'Блок клетки на 14 с', tag: 'клетка', col: '#e07a5f' },
    bomb: { icon: '💥', name: 'Динамит', desc: 'Взрыв 3×3 по врагам', tag: 'клетка', col: '#ff5252' },
    tornado: { icon: '🌪', name: 'Торнадо', desc: 'Разбросать врагов', tag: 'враг', col: '#9fd0e8' },
    swap: { icon: '🔁', name: 'Обмен короля', desc: 'Смена с королём', tag: 'своя', col: '#ffd23c' },
    clone: { icon: '🪞', name: 'Клон', desc: 'Копия своей фигуры', tag: 'своя', col: '#7ad9ff' },
    kingshot: { icon: '🔫', name: 'Ствол короля', desc: 'Снайпер по врагу', tag: 'враг', col: '#ff6a5a' },
    pickpocket: { icon: '🧤', name: 'Карманник', desc: 'Кража карты у врага', tag: 'сразу', col: '#c58bff' },
    reflect: { icon: '🪞', name: 'Отражение', desc: 'Секрет: ответный удар', tag: 'сразу', col: '#7ce0ff' },
    trojan: { icon: '🐴', name: 'Троянский конь', desc: 'Мина в рядах врага', tag: 'враг. пол.', col: '#ffbe55' },
    tax: { icon: '💸', name: 'Налоговая', desc: 'Отнять 2–4 🔮 у врага', tag: 'сразу', col: '#ffd23c' },
    berserk: { icon: '🔥', name: 'Берсерк', desc: 'Ход Q+N, потом гибнет', tag: 'своя', col: '#ff453a' },
    emp: { icon: '📡', name: 'ЭМИ', desc: 'Снос щитов + блок карт', tag: 'сразу', col: '#7ad9ff' },
    harpoon: { icon: '🪝', name: 'Гарпун', desc: 'Притянуть врага к себе', tag: 'враг', col: '#ffd23c' },
    kamikaze: { icon: '🚀', name: 'FPV-пешка', desc: 'Пешка таранит врага', tag: 'враг', col: '#ff6a4d' },
    mythic_armageddon: { icon: '☄', name: 'АРМАГЕДДОН', desc: '5 метеоров по врагам!', tag: 'МИФИК', col: '#ffd23c', mythic: true },
    mythic_zero: { icon: '❄', name: 'АБСОЛ. НОЛЬ', desc: 'Заморозить пол-армии!', tag: 'МИФИК', col: '#9be8ff', mythic: true },
    mythic_throne: { icon: '👑', name: 'ТРОН БЕССМ.', desc: '2 лучших реса + щиты!', tag: 'МИФИК', col: '#7affb2', mythic: true },
  };
  const EV_UI = {
    ev_gravity: { icon: '🧲', name: 'ГРАВИТАЦИЯ', desc: 'Сдвиг всей доски', col: '#ffd23c' },
    ev_air: { icon: '✈', name: 'АВИАУДАР', desc: 'Бомбы по ряду', col: '#ff6a4d' },
    ev_normandy: { icon: '⚓', name: 'НОРМАНДИЯ', desc: 'Обстрел + десант', col: '#7ad9ff' },
    ev_blackout: { icon: '🌑', name: 'БЛЭКАУТ', desc: 'Тьма на 15 с', col: '#b0a2ff' },
    ev_revolt: { icon: '⚔', name: 'БУНТ ПЕШЕК', desc: 'Пешки ↔ кони (15 с)', col: '#ffd23c' },
    ev_risen: { icon: '☠', name: 'ВОССТАНИЕ', desc: 'Рес лучших (тебе щит)', col: '#7affb2' },
    ev_ufo: { icon: '🛸', name: 'НЛО', desc: 'Унести врага', col: '#a0ffc8' },
    ev_catapult: { icon: '🪨', name: 'КАТАПУЛЬТА', desc: 'Бьёт врагов 14 с', col: '#ffb347' },
    ev_boss: { icon: '🤖', name: 'МЕХА-КОНЬ', desc: 'Призыв босса (2 HP)', col: '#ff4d63' },
    ev_party: { icon: '🎉', name: 'ДИСКОТЕКА', desc: 'Звезда + молот +2 🔮', col: '#ff7ad9' },
  };
  const TREE_UI = [
    { title: '⚔ Кровь', short: '⚔', nodes: [
      { id: 'blood_1', name: 'Жнец душ', cost: 2, req: null, desc: '+1 душа за каждое убийство' },
      { id: 'blood_2', name: 'Осколки метеора', cost: 5, req: 'blood_1', desc: 'Метеорит бьёт 3×3 (только врагов)' },
      { id: 'blood_3', name: 'Кровавый призыв', cost: 9, req: 'blood_2', desc: '50% шанс карты за любое взятие' },
    ] },
    { title: '🔮 Магия', short: '🔮', nodes: [
      { id: 'magic_1', name: 'Большой карман', cost: 2, req: null, desc: 'Лимит карт в руке: 3 → 5' },
      { id: 'magic_2', name: 'Азарт пешки', cost: 5, req: 'magic_1', desc: 'Шанс карты за ход пешкой: 50% → 80%' },
      { id: 'magic_3', name: 'Двойной каст', cost: 8, req: 'magic_2', desc: 'До 2 карт за ход + 1 карта сразу' },
    ] },
    { title: '🛡 Цитадель', short: '🛡', nodes: [
      { id: 'guard_1', name: 'Долгий щит', cost: 2, req: null, desc: 'Щит 18 с + щит королю сразу (8 с)' },
      { id: 'guard_2', name: 'Морозная хватка', cost: 5, req: 'guard_1', desc: 'Заморозка 15 с и 40% конь в десанте' },
      { id: 'guard_3', name: 'Бастион', cost: 10, req: 'guard_2', desc: 'Конь + тотем спасения короля (1 раз)' },
    ] },
    { title: '☠ Некромантия', short: '☠', nodes: [
      { id: 'necro_1', name: 'Бальзам', cost: 3, req: null, desc: 'Воскресшие со щитом (7 с), выкуп -1 🔮' },
      { id: 'necro_2', name: 'Зов могил', cost: 6, req: 'necro_1', desc: '40% карта за гибель фигуры; рес везде' },
      { id: 'necro_3', name: 'Армия теней', cost: 10, req: 'necro_2', desc: 'Сразу рес / ладья + 30% пешка за взятие' },
    ] },
    { title: '⚙ Инженерия', short: '⚙', nodes: [
      { id: 'eng_1', name: 'Автотурель', cost: 3, req: null, desc: 'Ставит турель (огонь раз в 12 с)' },
      { id: 'eng_2', name: 'Электростены', cost: 6, req: 'eng_1', desc: 'Твои стены бьют током соседей' },
      { id: 'eng_3', name: 'Перепрошивка', cost: 9, req: 'eng_2', desc: 'Катапульты бьют врага + 2-я турель (7 с)' },
    ] },
  ];

  function clearSpell() {
    S.spellSel = null; S.evSel = null; S.reviveSel = null; S.sacSel = false; S.stickerSel = null;
    renderer.spellTargets = []; renderer.spellHoverRow = null; renderer.spellAoe = null;
    $('spell-hint').classList.add('hidden');
    $('btn-spell-cancel').classList.add('hidden');
    $('sticker-pop').classList.add('hidden');
    $('grav-pop').classList.add('hidden');
    S.lastHandSig = ''; S.lastEvSig = '';
    if (S.snap) updateSpellsUI();
  }
  function emptyCellsFor(col, anyRow, enemyOnly) {
    const m = S.snap, lr = m.lv || 0;
    const occ = new Set(m.p.map((x) => x[1] * 8 + x[2]));
    const blk = new Set((m.o || []).map((x) => x[0] * 8 + x[1]));
    const mines = new Set((m.m || []).map((x) => x[0] * 8 + x[1]));
    const stars = new Set((m.y || []).map((x) => x[0] * 8 + x[1]));
    const items = new Set((m.i || []).map((x) => x[0] * 8 + x[1]));
    const out = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      if (lr > 0 && (r < lr || r > 7 - lr || c < lr || c > 7 - lr)) continue;
      const k = r * 8 + c;
      if (occ.has(k) || blk.has(k) || mines.has(k) || stars.has(k) || items.has(k)) continue;
      if (enemyOnly && (col === 'w' ? r > 3 : r < 4)) continue;
      if (!anyRow && !enemyOnly && (col === 'w' ? r < 4 : r > 3)) continue;
      out.push([r, c]);
    }
    return out;
  }
  function spellTargetsFor(card) {
    const g = S.game, m = S.snap;
    if (!g || !m || !card) return [];
    const me = g.you, out = [];
    const owned = new Set((m.upg && m.upg[me]) || []);
    if (card.target === 'row') {
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) out.push([r, c]);
      return out;
    }
    if (['meteor', 'bolt', 'kingshot', 'kamikaze'].includes(card.type)) {
      if (card.type === 'kamikaze' && !m.p.some((x) => x[3] === me && x[4] === 'P')) return [];
      for (const [, r, c, col, kind] of m.p) if (col !== me && kind !== 'K') out.push([r, c]);
    } else if (['freeze', 'tornado', 'harpoon'].includes(card.type)) {
      for (const [, r, c, col, kind] of m.p) if (col !== me && col !== 'x' && kind !== 'K') out.push([r, c]);
    } else if (card.type === 'defect') {
      for (const [, r, c, col, kind] of m.p) if (col !== me && col !== 'x' && kind !== 'K' && kind !== 'Q') out.push([r, c]);
    } else if (card.type === 'shield') {
      for (const [, r, c, col] of m.p) if (col === me) out.push([r, c]);
    } else if (card.type === 'evolve' || card.type === 'clone') {
      for (const [, r, c, col, kind] of m.p) if (col === me && kind !== 'K' && kind !== 'Q') out.push([r, c]);
    } else if (card.type === 'swap' || card.type === 'berserk') {
      for (const [, r, c, col, kind] of m.p) if (col === me && kind !== 'K') out.push([r, c]);
    } else if (['mine', 'wall', 'bomb'].includes(card.type)) {
      return emptyCellsFor(me, true, false);
    } else if (card.type === 'trojan') {
      return emptyCellsFor(me, false, true);
    } else if (card.type === 'paradrop') {
      return emptyCellsFor(me, false, false);
    } else if (card.type === 'resurrect') {
      return emptyCellsFor(me, owned.has('necro_2'), false);
    }
    return out;
  }
  function canAffordAny(souls, owned) {
    for (const br of TREE_UI) for (const n of br.nodes) {
      if (!owned.has(n.id) && (!n.req || owned.has(n.req)) && souls >= n.cost) return true;
    }
    return false;
  }
  function canAffordRevive(souls, grave, costs) {
    if (!grave || !grave.length) return false;
    return grave.some((x) => souls >= ((costs && costs[x.kind]) || 2));
  }
  function formatMeta(info, ownedSet) {
    const parts = [];
    if (info.rating && !info.bot) parts.push(String(info.rating));
    const brs = TREE_UI.map((b) => {
      const cnt = b.nodes.filter((n) => ownedSet.has(n.id)).length;
      return cnt ? `${b.short}${cnt}` : '';
    }).filter(Boolean);
    if (brs.length) parts.push(brs.join(' '));
    return parts.join(' · ');
  }
  function updateAnomBar(m) {
    const bar = $('anom-bar'); bar.textContent = '';
    const chips = [];
    if (m.grav) {
      const arr = { up: '⬆', down: '⬇', left: '⬅', right: '➡' }[m.grav[0]] || '';
      chips.push(['', `🧲 Гравитация ${arr} (${Math.max(0, Math.ceil(m.grav[1]))} с)`]);
    }
    if (m.bo > 0) chips.push(['dark', `🌑 Блэкаут: ${m.bo} с`]);
    if (m.rv > 0) chips.push(['rev', `⚔ Бунт пешек: ${m.rv} с`]);
    if (m.lv > 0) chips.push(['lava', `🌋 Лава: кольцо ${m.lv}`]);
    if (m.bossHp > 0) chips.push(['boss', `🤖 Босс Меха-конь: ${m.bossHp}/2 HP`]);
    bar.classList.toggle('hidden', !chips.length);
    for (const [cls, txt] of chips) {
      const sp = document.createElement('span'); sp.className = 'anom-chip ' + cls; sp.textContent = txt; bar.append(sp);
    }
  }
  function updateSpellsUI() {
    const g = S.game, m = S.snap;
    if (!g || !m) return;
    const me = g.you, opp = me === 'w' ? 'b' : 'w';
    const mySouls = (m.souls && m.souls[me]) || 0;
    const oppSouls = (m.souls && m.souls[opp]) || 0;
    const owned = new Set((m.upg && m.upg[me]) || []);
    const oppOwned = new Set((m.upg && m.upg[opp]) || []);
    const myGrave = (m.grave && m.grave[me]) || [];
    const oppGrave = (m.grave && m.grave[opp]) || [];
    const myCosts = (m.rc && m.rc[me]) || { P: 2, N: 4, B: 4, R: 6, Q: 10 };
    const cards = m.cards || [];
    const maxH = (m.mh && m.mh[me]) || 3;
    const used = (m.sp && m.sp[me]) || 0;
    const maxSp = (m.ms && m.ms[me]) || 1;
    const myEmp = (m.emp && m.emp[me]) || 0;
    const oppEmp = (m.emp && m.emp[opp]) || 0;
    const myRf = !!(m.rf && m.rf[me]);
    const myTurn = !m.over && m.turn === me && myEmp <= 0;
    const dropPct = owned.has('magic_2') ? 80 : 50;
    const myPity = (m.pity && m.pity[me]) || 0;
    const myCm = (m.cm && m.cm[me]) || 0;
    const oppCm = (m.cm && m.cm[opp]) || 0;

    $('me-souls').textContent = '🔮 ' + mySouls;
    $('opp-souls').textContent = '🔮 ' + oppSouls;
    $('me-grave').textContent = '⚰ ' + myGrave.length;
    $('opp-grave').textContent = '⚰ ' + oppGrave.length;
    $('opp-cards').textContent = '🃏 ' + ((m.hc && m.hc[opp]) || 0);
    $('opp-evc').classList.toggle('hidden', !((m.evc && m.evc[opp]) > 0));
    $('tree-souls').textContent = '🔮 ' + mySouls;
    $('grave-souls').textContent = '🔮 ' + mySouls;
    $('me-rf').classList.toggle('hidden', !myRf);
    $('me-emp').classList.toggle('hidden', myEmp <= 0);
    if (myEmp > 0) $('me-emp').textContent = `🔇 ${myEmp} с`;
    $('opp-emp').classList.toggle('hidden', oppEmp <= 0);
    if (oppEmp > 0) $('opp-emp').textContent = `🔇 ${oppEmp} с`;

    $('me-combo').classList.toggle('hidden', myCm < 2);
    if (myCm >= 2) $('me-combo').textContent = `🔥 ×${myCm}`;
    $('opp-combo').classList.toggle('hidden', oppCm < 2);
    if (oppCm >= 2) $('opp-combo').textContent = `🔥 ×${oppCm}`;

    $('me-meta').textContent = formatMeta(me === 'w' ? g.white : g.black, owned);
    $('opp-meta').textContent = formatMeta(opp === 'w' ? g.white : g.black, oppOwned);
    updateAnomBar(m);

    $('spell-count').textContent = `${cards.length}/${maxH >= 50 ? '∞' : maxH}`;
    $('spell-uses').textContent = !m.over && m.turn === me ? (myEmp > 0 ? '· ЭМИ!' : `· кастов: ${Math.max(0, maxSp - used)}`) : '';
    const pityEl = $('spell-pity');
    if (myPity >= 2 && cards.length < maxH && !m.over) { pityEl.textContent = '100% след. пешка!'; pityEl.classList.remove('hidden'); }
    else pityEl.classList.add('hidden');

    const evCard = m.evCard || null;
    const canCraft = !m.over && myEmp <= 0 && cards.length >= 3;
    const canEvCraft = !m.over && myEmp <= 0 && !evCard && cards.length >= 2 && mySouls >= 4;
    $('btn-craft').disabled = !canCraft;
    $('btn-craft').classList.toggle('ready', canCraft);
    $('btn-evcraft').disabled = !canEvCraft;
    $('btn-evcraft').classList.toggle('ready', canEvCraft);
    const evSig = JSON.stringify([evCard, myTurn, mySouls, myEmp > 0, S.evSel && S.evSel.id, m.over, m.bossHp > 0, m.bo > 0, m.rv > 0, !!m.grav, (m.grave && ((m.grave.w && m.grave.w.length) || (m.grave.b && m.grave.b.length))) > 0]);
    if (evSig !== S.lastEvSig) {
      S.lastEvSig = evSig;
      const slot = $('ev-slot'); slot.textContent = '';
      if (!evCard) {
        const em = document.createElement('div'); em.className = 'ev-empty';
        em.innerHTML = '<b>🌪 ИВЕНТ-СЛОТ</b><span>' + (m.mut && m.mut.turbo ? '14%' : '7%') + ' с пешки<br>или 2 карты + 4🔮</span>';
        slot.append(em);
      } else {
        const ui = EV_UI[evCard.type] || { icon: '🌪', name: evCard.type, desc: '', col: '#ff9f43' };
        const wrap = document.createElement('div'); wrap.className = 'ecard-wrap';
        const b = document.createElement('button'); b.type = 'button';
        b.className = 'ecard' + (S.evSel && S.evSel.id === evCard.id ? ' active' : '');
        let blocked = !myTurn || mySouls < evCard.cost;
        if (evCard.type === 'ev_boss' && m.bossHp > 0) blocked = true;
        if (evCard.type === 'ev_blackout' && m.bo > 0) blocked = true;
        if (evCard.type === 'ev_revolt' && m.rv > 0) blocked = true;
        if (evCard.type === 'ev_gravity' && m.grav) blocked = true;
        if (evCard.type === 'ev_risen' && !(myGrave.length || oppGrave.length)) blocked = true;
        b.disabled = blocked;
        b.title = `${ui.desc} (стоимость: ${evCard.cost} 🔮)`;
        const si = document.createElement('span'); si.className = 'si'; si.textContent = ui.icon;
        const sn = document.createElement('span'); sn.className = 'sn'; sn.textContent = ui.name;
        const sd = document.createElement('span'); sd.className = 'sd'; sd.textContent = ui.desc;
        const sc = document.createElement('span'); sc.className = 'scost'; sc.textContent = evCard.cost > 0 ? `Каст: ${evCard.cost} 🔮` : 'БЕСПЛАТНО +2🔮';
        b.append(si, sn, sd, sc);
        b.addEventListener('click', () => {
          CWr.audio.unlock();
          if (blocked) return;
          if (S.evSel && S.evSel.id === evCard.id) { clearSpell(); return; }
          if (evCard.target === 'instant') { send({ t: 'evcast', arg: null }); clearSpell(); return; }
          if (evCard.target === 'dir') {
            clearSel(); S.spellSel = null; S.reviveSel = null; S.sacSel = false; S.stickerSel = null; S.evSel = evCard;
            CWr.modalCtx = '1v1';
            $('grav-pop').classList.remove('hidden');
            $('spell-hint').textContent = 'Выбери направление гравитации!';
            $('spell-hint').classList.remove('hidden');
            $('btn-spell-cancel').classList.remove('hidden');
            S.lastEvSig = ''; updateSpellsUI(); return;
          }
          clearSel(); S.spellSel = null; S.reviveSel = null; S.sacSel = false; S.stickerSel = null; S.evSel = evCard;
          let tgts = [];
          if (evCard.target === 'row') {
            for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) tgts.push([r, c]);
          } else if (evCard.type === 'ev_ufo') {
            for (const [, r, c, col, kind] of m.p) if (col !== me && col !== 'x' && kind !== 'K') tgts.push([r, c]);
          } else if (evCard.type === 'ev_catapult') {
            tgts = emptyCellsFor(me, true, false);
          }
          if (!tgts.length) { toast('Нет подходящих целей на доске', true); S.evSel = null; return; }
          renderer.spellColor = ui.col;
          renderer.spellTargets = evCard.target === 'row' ? [] : tgts;
          renderer.spellHoverRow = null; renderer.spellAoe = null;
          $('spell-hint').textContent = evCard.target === 'row' ? `Кликни ряд: ${ui.name}` : `Выбери цель: ${ui.name}`;
          $('spell-hint').classList.remove('hidden'); $('btn-spell-cancel').classList.remove('hidden');
          S.lastEvSig = ''; updateSpellsUI();
        });
        const del = document.createElement('button'); del.type = 'button'; del.className = 'scard-del';
        del.textContent = '×+3'; del.title = 'Распылить ивент-карту в +3 🔮';
        del.disabled = !!m.over;
        del.addEventListener('click', (e) => { e.stopPropagation(); CWr.audio.unlock(); if (S.evSel) clearSpell(); send({ t: 'evsalvage' }); });
        wrap.append(b, del); slot.append(wrap);
      }
    }
    $('btn-tree').classList.toggle('can-buy', !m.over && canAffordAny(mySouls, owned));
    $('btn-grave').classList.toggle('has-rev', !m.over && canAffordRevive(mySouls, myGrave, myCosts));

    const sig = JSON.stringify([cards, myTurn, used, maxSp, S.spellSel && S.spellSel.id, dropPct, myPity, m.over, myEmp > 0]);
    if (sig !== S.lastHandSig) {
      S.lastHandSig = sig;
      const box = $('spell-hand'); box.textContent = '';
      if (!cards.length) {
        const em = document.createElement('div'); em.className = 'spell-empty';
        em.textContent = myPity >= 2 ? 'Следующий ход пешкой гарантированно даст карту!' : `Ходи пешкой — ${dropPct}% шанс получить карту (×3 гарант)`;
        box.append(em);
      } else {
        for (const c of cards) {
          const ui = SPELL_UI[c.type] || { icon: '✨', name: c.type, desc: '', tag: '', col: '#ffd23c' };
          const wrap = document.createElement('div'); wrap.className = 'scard-wrap';
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'scard' + (c.mythic || ui.mythic ? ' mythic' : '') + (S.spellSel && S.spellSel.id === c.id ? ' active' : '');
          b.title = `${ui.desc} (${ui.tag})`;
          b.disabled = !myTurn || used >= maxSp;
          const si = document.createElement('span'); si.className = 'si'; si.textContent = ui.icon;
          const sn = document.createElement('span'); sn.className = 'sn'; sn.textContent = ui.name;
          const sd = document.createElement('span'); sd.className = 'sd'; sd.textContent = ui.desc;
          const st = document.createElement('span'); st.className = 'st'; st.textContent = ui.tag;
          b.append(si, sn, sd, st);
          b.addEventListener('click', () => {
            CWr.audio.unlock();
            if (!myTurn || used >= maxSp) return;
            if (S.spellSel && S.spellSel.id === c.id) { clearSpell(); return; }
            if (c.target === 'instant') { send({ t: 'spell', id: c.id }); clearSpell(); return; }
            clearSel(); S.evSel = null; S.reviveSel = null; S.sacSel = false; S.stickerSel = null; S.spellSel = c; $('grav-pop').classList.add('hidden');
            const tgts = spellTargetsFor(c);
            if (!tgts.length) { toast('Нет подходящих целей на доске', true); S.spellSel = null; return; }
            renderer.spellColor = ui.col;
            renderer.spellTargets = c.target === 'row' ? [] : tgts;
            renderer.spellHoverRow = null; renderer.spellAoe = null;
            let hintTxt = c.target === 'row' ? `Кликни любой ряд: ${ui.name}` : `Выбери цель: ${ui.name}`;
            if (c.type === 'resurrect') {
              const ord = { Q: 5, R: 4, B: 3, N: 3, P: 1 };
              const gList = (S.snap.grave && S.snap.grave[S.game.you]) || [];
              if (gList.length) {
                const best = gList.slice().sort((a, b) => (ord[b.kind] || 0) - (ord[a.kind] || 0))[0];
                hintTxt = `Куда воскресить: ${PIECE_NAME[best.kind]} ${PIECE_ICON[best.kind]}`;
              } else hintTxt = 'Кладбище пусто — появится пешка';
            }
            $('spell-hint').textContent = hintTxt;
            $('spell-hint').classList.remove('hidden');
            $('btn-spell-cancel').classList.remove('hidden');
            S.lastHandSig = ''; updateSpellsUI();
          });
          const del = document.createElement('button');
          del.type = 'button'; del.className = 'scard-del';
          const salVal = c.mythic ? 3 : 1;
          del.textContent = `×+${salVal}`;
          del.title = `Распылить карту в +${salVal} 🔮 душу`;
          del.disabled = !!m.over;
          del.addEventListener('click', (e) => {
            e.stopPropagation(); CWr.audio.unlock();
            if (S.spellSel && S.spellSel.id === c.id) clearSpell();
            send({ t: 'salvage', id: c.id });
          });
          wrap.append(b, del); box.append(wrap);
        }
      }
    }
    if (CWr.modalCtx !== '4p' && !$('tree-modal').classList.contains('hidden')) {
      const tsig = JSON.stringify([mySouls, [...owned], m.over]);
      if (tsig !== S.lastTreeSig) { S.lastTreeSig = tsig; renderTree(mySouls, owned, m.over, TREE_UI, (id) => send({ t: 'upgrade', node: id })); }
    }
    if (CWr.modalCtx !== '4p' && !$('grave-modal').classList.contains('hidden')) {
      const gsig = JSON.stringify([mySouls, myGrave, oppGrave, myCosts, owned.has('necro_2'), m.over]);
      if (gsig !== S.lastGraveSig) {
        S.lastGraveSig = gsig;
        renderGrave(mySouls, myGrave, oppGrave, myCosts, owned.has('necro_2'), m.over, (entry) => {
          const tgts = emptyCellsFor(S.game.you, owned.has('necro_2'), false);
          if (!tgts.length) { toast('Нет свободных клеток для воскрешения!', true); return; }
          $('grave-modal').classList.add('hidden');
          clearSel(); S.spellSel = null; S.sacSel = false; S.stickerSel = null; S.reviveSel = entry;
          renderer.spellColor = '#5affa0'; renderer.spellTargets = tgts;
          $('spell-hint').textContent = `Куда воскресить: ${PIECE_NAME[entry.kind]}?`;
          $('spell-hint').classList.remove('hidden'); $('btn-spell-cancel').classList.remove('hidden');
        });
      }
    }
  }
  function renderTree(souls, owned, over, branches, onBuy) {
    const grid = $('tree-grid'); grid.textContent = '';
    const list = branches || TREE_UI;
    for (const br of list) {
      const col = document.createElement('div'); col.className = 'tbranch';
      const h = document.createElement('h3'); h.textContent = br.title; col.append(h);
      br.nodes.forEach((n, i) => {
        if (i > 0) { const cn = document.createElement('div'); cn.className = 'tconn' + (owned.has(br.nodes[i - 1].id) ? ' on' : ''); col.append(cn); }
        const isOwned = owned.has(n.id), unlocked = !n.req || owned.has(n.req), avail = !over && !isOwned && unlocked && souls >= n.cost;
        const b = document.createElement('button'); b.type = 'button';
        b.className = 'tnode' + (isOwned ? ' owned' : avail ? ' avail' : '');
        b.disabled = !avail;
        const hd = document.createElement('div'); hd.className = 'tn-head';
        const nm = document.createElement('span'); nm.textContent = n.name;
        const cs = document.createElement('span'); cs.className = 'tn-cost'; cs.textContent = isOwned ? '✓' : `🔮 ${n.cost}`;
        hd.append(nm, cs);
        const ds = document.createElement('div'); ds.className = 'tn-desc'; ds.textContent = n.desc;
        b.append(hd, ds);
        if (avail) b.addEventListener('click', () => { CWr.audio.unlock(); onBuy(n.id); });
        col.append(b);
      });
      grid.append(col);
    }
  }
  function renderGrave(souls, myGrave, oppGrave, costs, anyRow, over, onPick, ruleText) {
    $('grave-rule').textContent = ruleText || (anyRow
      ? 'Некромантия II: можешь воскресить фигуру на ЛЮБУЮ пустую клетку доски!'
      : 'Выбери павшую фигуру, чтобы воскресить её за души на пустую клетку своей половины.');
    const list = $('grave-list'); list.textContent = '';
    if (!myGrave.length) {
      const p = document.createElement('div'); p.className = 'muted tiny'; p.textContent = 'Твоих павших фигур пока нет.'; list.append(p);
    } else {
      const sorted = myGrave.slice().sort((a, b) => ((costs[b.kind] || 0) - (costs[a.kind] || 0)));
      for (const entry of sorted) {
        const cost = costs[entry.kind] || 2, avail = !over && souls >= cost;
        const b = document.createElement('button'); b.type = 'button'; b.className = 'gcard'; b.disabled = !avail;
        const gi = document.createElement('span'); gi.className = 'gi'; gi.textContent = PIECE_ICON[entry.kind] || '?';
        const gn = document.createElement('span'); gn.className = 'gn'; gn.textContent = PIECE_NAME[entry.kind] || entry.kind;
        const gc = document.createElement('span'); gc.className = 'gc'; gc.textContent = `🔮 ${cost}`;
        b.append(gi, gn, gc);
        if (avail) b.addEventListener('click', () => { CWr.audio.unlock(); onPick(entry); });
        list.append(b);
      }
    }
    const oppBox = $('grave-opp');
    if (!oppGrave.length) oppBox.textContent = 'Пока пусто.';
    else oppBox.textContent = oppGrave.map((x) => PIECE_ICON[x.kind] || x.kind).join(' ');
  }
  function renderAwards(id, list) {
    const box = $(id); if (!box) return; box.textContent = '';
    if (!list || !list.length) return;
    for (const a of list) {
      const row = document.createElement('div'); row.className = 'award-row';
      const ai = document.createElement('span'); ai.className = 'ai'; ai.textContent = a.icon;
      const b = document.createElement('b'); b.textContent = a.title;
      const w = document.createElement('span'); w.className = 'aw-who'; w.textContent = a.who;
      const d = document.createElement('span'); d.className = 'aw-d'; d.textContent = a.detail;
      row.append(ai, b, w, d); box.append(row);
    }
  }
  function openGrave() {
    CWr.audio.unlock();
    if (!S.game || !S.snap) return;
    CWr.modalCtx = '1v1'; S.lastGraveSig = '';
    $('grave-modal').classList.remove('hidden');
    updateSpellsUI();
  }
  $('btn-spell-cancel').addEventListener('click', clearSpell);
  $('btn-craft').addEventListener('click', () => { CWr.audio.unlock(); if (S.game && S.snap) send({ t: 'craft' }); });
  $('btn-evcraft').addEventListener('click', () => { CWr.audio.unlock(); if (S.game && S.snap) send({ t: 'evcraft' }); });
  document.querySelectorAll('#grav-pop button[data-d]').forEach((btn) => btn.addEventListener('click', () => {
    CWr.audio.unlock();
    const dir = btn.dataset.d;
    $('grav-pop').classList.add('hidden');
    if (CWr.modalCtx === '4p' && CWr.onGrav4) { CWr.onGrav4(dir); return; }
    if (S.evSel && S.evSel.type === 'ev_gravity') send({ t: 'evcast', arg: dir });
    clearSpell();
  }));
  $('btn-grav-close').addEventListener('click', () => {
    $('grav-pop').classList.add('hidden');
    if (CWr.modalCtx === '4p' && CWr.clearSpell4) CWr.clearSpell4(); else clearSpell();
  });
  $('btn-sticker').addEventListener('click', () => { CWr.audio.unlock(); CWr.modalCtx = '1v1'; $('sticker-pop').classList.toggle('hidden'); });
  document.querySelectorAll('#sticker-pop button').forEach((btn) => btn.addEventListener('click', () => {
    const code = btn.dataset.s;
    $('sticker-pop').classList.add('hidden');
    if (CWr.modalCtx === '4p' && CWr.onSticker4) { CWr.onSticker4(code); return; }
    clearSel(); S.spellSel = null; S.reviveSel = null; S.sacSel = false; S.stickerSel = code;
    $('spell-hint').textContent = 'Кликни любую клетку для стикера ' + btn.textContent;
    $('spell-hint').classList.remove('hidden'); $('btn-spell-cancel').classList.remove('hidden');
  }));
  $('btn-sac').addEventListener('click', () => {
    CWr.audio.unlock();
    $('grave-modal').classList.add('hidden');
    if (CWr.modalCtx === '4p' && CWr.onSac4) { CWr.onSac4(); return; }
    if (!S.game || !S.snap) return;
    const tgts = S.snap.p.filter((x) => x[3] === S.game.you && x[4] !== 'K').map((x) => [x[1], x[2]]);
    if (!tgts.length) { toast('Нет фигур для жертвы', true); return; }
    clearSel(); S.spellSel = null; S.reviveSel = null; S.stickerSel = null; S.sacSel = true;
    renderer.spellColor = '#ff453a'; renderer.spellTargets = tgts;
    $('spell-hint').textContent = '🩸 Выбери свою фигуру для жертвы';
    $('spell-hint').classList.remove('hidden'); $('btn-spell-cancel').classList.remove('hidden');
  });
  $('btn-grave').addEventListener('click', openGrave);
  $('me-grave').addEventListener('click', openGrave);
  $('btn-grave-close').addEventListener('click', () => $('grave-modal').classList.add('hidden'));
  $('grave-modal').addEventListener('click', (e) => { if (e.target === $('grave-modal')) $('grave-modal').classList.add('hidden'); });
  $('btn-tree').addEventListener('click', () => {
    CWr.audio.unlock();
    if (!S.game || !S.snap) return;
    CWr.modalCtx = '1v1'; S.lastTreeSig = '';
    $('tree-modal').classList.remove('hidden');
    updateSpellsUI();
  });
  $('btn-tree-close').addEventListener('click', () => $('tree-modal').classList.add('hidden'));
  $('tree-modal').addEventListener('click', (e) => { if (e.target === $('tree-modal')) $('tree-modal').classList.add('hidden'); });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      $('tree-modal').classList.add('hidden');
      $('grave-modal').classList.add('hidden');
      $('sticker-pop').classList.add('hidden');
      $('grav-pop').classList.add('hidden');
      if (S.spellSel || S.evSel || S.reviveSel || S.sacSel || S.stickerSel) clearSpell();
      if (CWr.modalCtx === '4p' && CWr.clearSpell4) CWr.clearSpell4();
    }
  });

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
      $(pre + '-meta').textContent = i.rating && !i.bot ? String(i.rating) : '';
      drawMini($('av-' + (pre === 'me' ? 'me' : 'opp')), c);
    };
    fill('me', me); fill('opp', opp);
    $('game-tag').textContent = g.ranked ? 'Рейтинговая' : (g.mode === 'bot' ? 'С компьютером' : 'Дружеская');
    $('game-tag').className = 'tag ' + (g.ranked ? 'warn' : '');
  }
  function onStart(m) {
    S.game = m; S.snap = null; S.deferred = []; hideResult(); S.room = null; m.rates = []; $('movelist').textContent = ''; resetVerdicts();
    S.lastHandSig = ''; S.lastEvSig = ''; S.lastTreeSig = ''; S.lastGraveSig = ''; clearSpell(); $('tree-modal').classList.add('hidden'); $('grave-modal').classList.add('hidden');
    renderer.reset(m.you); setBars(); show('game');
    CWr.modalCtx = '1v1';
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
    if (S.sacSel) {
      const tgts = m.p.filter((x) => x[3] === S.game.you && x[4] !== 'K').map((x) => [x[1], x[2]]);
      if (m.over || !tgts.length) clearSpell(); else renderer.spellTargets = tgts;
    } else if (S.reviveSel) {
      const me = S.game.you, myGrave = (m.grave && m.grave[me]) || [], owned = new Set((m.upg && m.upg[me]) || []);
      if (m.over || !myGrave.some((x) => x.gid === S.reviveSel.gid)) clearSpell();
      else renderer.spellTargets = emptyCellsFor(me, owned.has('necro_2'));
    } else if (S.evSel) {
      if (m.turn !== S.game.you || m.over || !m.evCard || m.evCard.id !== S.evSel.id) clearSpell();
      else if (S.evSel.type === 'ev_ufo') renderer.spellTargets = m.p.filter((x) => x[3] !== S.game.you && x[3] !== 'x' && x[4] !== 'K').map((x) => [x[1], x[2]]);
      else if (S.evSel.type === 'ev_catapult') renderer.spellTargets = emptyCellsFor(S.game.you, true, false);
    } else if (S.spellSel && (m.turn !== S.game.you || m.over || !(m.cards || []).some((c) => c.id === S.spellSel.id))) {
      clearSpell();
    } else if (S.spellSel && S.spellSel.target !== 'row') {
      renderer.spellTargets = spellTargetsFor(S.spellSel);
    }
    updateSpellsUI();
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
  function pieces() { return S.snap ? S.snap.p.map(([id, r, c, color, kind, , , berserk]) => ({ id, r, c, color, kind, berserk: !!berserk })) : []; }
  function refreshHints() {
    const [r, c] = renderer.selected;
    const obst = S.snap.o.map(([rr, cc]) => ({ r: rr, c: cc }));
    renderer.hints = renderer.frozen.some((f) => f.r === r && f.c === c) ? [] : CWr.legalMoves(pieces(), obst, r, c, renderer.shields, S.snap.lv || 0);
  }
  function boardClick(e) {
    CWr.audio.unlock();
    const g = S.game, m = S.snap; if (!g || !m || m.over || renderer.mode !== 'board') return;
    const rect = $('board').getBoundingClientRect();
    const sq = renderer.squareAt((e.clientX - rect.left) / rect.width * CWr.W, (e.clientY - rect.top) / rect.height * CWr.W);
    if (!sq) return;
    const [r, c] = sq;
    if (S.stickerSel) {
      send({ t: 'sticker', r, c, code: S.stickerSel });
      clearSpell(); return;
    }
    if (S.sacSel) {
      if (renderer.spellTargets.some(([tr, tc]) => tr === r && tc === c)) send({ t: 'sacrifice', pos: [r, c] });
      clearSpell(); return;
    }
    if (S.evSel) {
      if (S.evSel.target === 'row' || (S.evSel.target !== 'dir' && renderer.spellTargets.some(([tr, tc]) => tr === r && tc === c))) {
        send({ t: 'evcast', arg: [r, c] });
      }
      clearSpell(); return;
    }
    if (S.reviveSel) {
      if (renderer.spellTargets.some(([tr, tc]) => tr === r && tc === c)) {
        send({ t: 'revive', gid: S.reviveSel.gid, to: [r, c] });
      }
      clearSpell();
      return;
    }
    if (S.spellSel) {
      if (S.spellSel.target === 'row' || renderer.spellTargets.some(([tr, tc]) => tr === r && tc === c)) {
        send({ t: 'spell', id: S.spellSel.id, to: [r, c] });
      }
      clearSpell();
      return;
    }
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
  $('board').addEventListener('pointermove', (e) => {
    const active = S.spellSel || S.evSel;
    if (!active || !S.game || !S.snap) { renderer.spellHoverRow = null; renderer.spellAoe = null; return; }
    const rect = $('board').getBoundingClientRect();
    const sq = renderer.squareAt((e.clientX - rect.left) / rect.width * CWr.W, (e.clientY - rect.top) / rect.height * CWr.W);
    if (!sq) { renderer.spellHoverRow = null; renderer.spellAoe = null; return; }
    const owned = new Set((S.snap.upg && S.snap.upg[S.game.you]) || []);
    renderer.spellHoverRow = active.target === 'row' ? sq[0] : null;
    const isAoe = !!S.spellSel && (S.spellSel.type === 'bomb' || (S.spellSel.type === 'meteor' && owned.has('blood_2')));
    renderer.spellAoe = isAoe ? sq : null;
  });
  $('board').addEventListener('pointerleave', () => { renderer.spellHoverRow = null; renderer.spellAoe = null; });
  $('btn-resign').addEventListener('click', () => {
    if (S.game && S.snap && !S.snap.over && confirm('Сдаться?')) send({ t: 'resign' });
  });

  // ---------- конец игры ----------
  function onEnd(m) {
    if (!S.game) return;
    const res = !m.winner || m.winner === 'd' ? 'draw' : (m.winner === m.you ? 'win' : 'loss');
    const show1 = () => showResult(res, m);
    S.resultOpen = true; clearSel(); clearSpell(); $('tree-modal').classList.add('hidden'); $('grave-modal').classList.add('hidden');
    if (m.reason === 'king' && res !== 'draw') {
      let done = false; const fin = () => { if (done) return; done = true; renderer.mode = 'board'; $('board').removeEventListener('pointerdown', skip, true); show1(); };
      const skip = (e) => { e.stopPropagation(); renderer.onSceneDone = null; fin(); };
      $('board').addEventListener('pointerdown', skip, true);
      renderer.startScene(m.winner, fin);
    } else show1();
    CWr.audio.play(res === 'win' ? 'win' : res === 'loss' ? 'lose' : 'click');
  }
  function showResult(res, m) {
    $('tree-modal').classList.add('hidden'); $('grave-modal').classList.add('hidden');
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
    renderAwards('res-awards', m.awards || []);
    $('result').classList.remove('hidden');
    if (m.ranked && S.user && !S.user.guest) { S.user.rating = m.rating; updateChip(); }
  }
  function hideResult() {
    $('result').classList.add('hidden'); $('tree-modal').classList.add('hidden'); $('grave-modal').classList.add('hidden'); clearSpell(); S.resultOpen = false;
    const q = S.deferred; S.deferred = []; for (const [fn, m] of q) fn(m);
  }
  function backToMenu() { const g = S.game; S.game = null; S.snap = null; hideResult(); if (S.screen === 'game') show(S.room ? 'room' : 'menu'); send({ t: 'profile' }); return g; }
  $('res-menu').addEventListener('click', () => { S.room ? 0 : 0; backToMenu(); });
  $('res-again').addEventListener('click', () => {
    const g = backToMenu();
    if (!g) return;
    if (g.mode === 'bot') send({ t: 'bot', level: S.level, mut: readMut('mut-menu', 'tt-menu') });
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

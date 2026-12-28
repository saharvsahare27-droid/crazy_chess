'use strict';
// Звуки синтезируются на лету (WebAudio) - никаких файлов.
(function () {
  let ctx = null, master = null, noiseBuf = null;
  const lastPlayed = {};
  const state = { muted: false };
  try { state.muted = localStorage.getItem('cw_mute') === '1'; } catch (e) { /* ignore */ }

  function init() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.7; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  function tone(freq, dur, type = 'sine', vol = 0.15, to = null, delay = 0) {
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol = 0.2, lp = 2000, delay = 0) {
    const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.value = lp;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  const SOUNDS = {
    move: () => { tone(520, 0.07, 'triangle', 0.14, 360); noise(0.04, 0.05, 3000); },
    capture: () => { noise(0.12, 0.18, 1400); tone(150, 0.14, 'sine', 0.2, 70); },
    kill: () => { tone(320, 0.11, 'triangle', 0.1, 90); noise(0.08, 0.06, 2500); },
    boom: () => { noise(0.8, 0.5, 450); tone(80, 0.7, 'sine', 0.4, 28); },
    gun: () => { noise(0.28, 0.45, 5000); tone(130, 0.22, 'square', 0.12, 40); },
    car: () => { tone(330, 0.2, 'square', 0.05); tone(415, 0.2, 'square', 0.05); tone(330, 0.2, 'square', 0.05, null, 0.26); tone(415, 0.2, 'square', 0.05, null, 0.26); },
    catapult: () => { tone(90, 0.14, 'sawtooth', 0.1, 220); noise(0.1, 0.08, 800); },
    portal: () => { tone(260, 0.35, 'sine', 0.12, 1000); tone(400, 0.35, 'triangle', 0.06, 1400); },
    upgrade: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'triangle', 0.1, null, i * 0.07)); },
    plane: () => { tone(110, 1.5, 'sawtooth', 0.06, 160); tone(113, 1.5, 'sawtooth', 0.05, 164); noise(1.4, 0.05, 500); },
    hit: () => { noise(0.5, 0.35, 700); tone(100, 0.4, 'sine', 0.3, 35); },
    whistle: () => { tone(1800, 1.5, 'sine', 0.07, 260); },
    charge: () => { tone(300, 0.6, 'sawtooth', 0.04, 1200); },
    meteor: () => { noise(1.4, 0.65, 380); tone(60, 1.2, 'sine', 0.5, 22); noise(0.6, 0.3, 2500, 0.05); },
    thunder: () => { noise(0.1, 0.5, 8000); noise(1.3, 0.4, 300, 0.08); tone(55, 1.0, 'sine', 0.3, 30, 0.08); },
    ufo: () => { for (let i = 0; i < 8; i++) tone(420 + (i % 2) * 140, 0.22, 'sine', 0.07, 520 - (i % 2) * 100, i * 0.2); },
    brilliant: () => { [784, 988, 1175, 1568, 1976, 2349].forEach((f, i) => tone(f, 0.35, 'sine', 0.1, null, i * 0.06)); tone(392, 0.6, 'triangle', 0.1); noise(0.25, 0.04, 9000, 0.3); },
    blunder: () => { [392, 349, 311, 262].forEach((f, i) => tone(f, 0.3, 'sawtooth', 0.09, f * 0.93, i * 0.18)); },
    freeze: () => { [1568, 2093, 2637, 3136].forEach((f, i) => tone(f, 0.25, 'sine', 0.06, null, i * 0.05)); noise(0.2, 0.05, 9000); },
    defect: () => { tone(300, 0.5, 'sine', 0.12, 900); tone(900, 0.4, 'triangle', 0.08, 300, 0.4); },
    tornado: () => { noise(1.5, 0.25, 900); tone(140, 1.4, 'sawtooth', 0.05, 420); },
    sparkle: () => { [1318, 1760, 2093].forEach((f, i) => tone(f, 0.18, 'sine', 0.07, null, i * 0.07)); },
    bonus: () => { [659, 784, 988, 1319, 1568].forEach((f, i) => tone(f, 0.16, 'square', 0.06, null, i * 0.06)); },
    party: () => { [523, 659, 523, 784, 659, 1047].forEach((f, i) => tone(f, 0.14, 'square', 0.06, null, i * 0.1)); noise(0.3, 0.1, 6000, 0.2); },
    shield: () => { tone(500, 0.3, 'sine', 0.1, 1400); tone(1400, 0.3, 'triangle', 0.05, 900, 0.1); },
    clang: () => { tone(900, 0.25, 'square', 0.08, 500); noise(0.08, 0.1, 6000); },
    whoosh: () => { noise(0.7, 0.14, 1800); tone(500, 0.6, 'sine', 0.05, 200); },
    warp: () => { for (let i = 0; i < 6; i++) tone(900 - i * 110, 0.12, 'square', 0.05, null, i * 0.07); },
    horn: () => { tone(98, 1.3, 'sawtooth', 0.12); tone(147, 1.3, 'sawtooth', 0.08); },
    naval: () => { noise(0.35, 0.35, 500); tone(70, 0.5, 'sine', 0.35, 30); tone(2000, 0.9, 'sine', 0.04, 500, 0.15); },
    great: () => { tone(660, 0.14, 'triangle', 0.1); tone(990, 0.24, 'triangle', 0.1, null, 0.1); },
    timeout: () => { tone(120, 0.3, 'sawtooth', 0.12); },
    fanfare: () => { tone(110, 0.6, 'sawtooth', 0.06, 220); },
    win: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.22, 'triangle', 0.13, null, i * 0.1)); },
    lose: () => { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.28, 'triangle', 0.12, null, i * 0.14)); },
    click: () => { tone(700, 0.04, 'triangle', 0.07); },
  };
  window.CW = Object.assign(window.CW || {}, {
    audio: {
      get muted() { return state.muted; },
      unlock() { if (init() && ctx.state === 'suspended') ctx.resume(); },
      toggle() { state.muted = !state.muted; try { localStorage.setItem('cw_mute', state.muted ? '1' : '0'); } catch (e) { /* ignore */ } return state.muted; },
      play(name) {
        if (state.muted || !ctx || ctx.state !== 'running') return;
        const now = performance.now();
        if (lastPlayed[name] && now - lastPlayed[name] < (name === 'kill' ? 70 : 40)) return;
        lastPlayed[name] = now;
        if (SOUNDS[name]) SOUNDS[name]();
      },
    },
  });
})();

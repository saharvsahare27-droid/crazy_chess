'use strict';
// Подсказки ходов на клиенте (сервер всё равно проверяет каждый ход сам).
(function () {
  const inb = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  // pieces: [{r,c,color,kind,berserk}], obst: [{r,c}], shields: [{r,c}], lavaRing: number
  function legalMoves(pieces, obst, r, c, shields, lavaRing) {
    const grid = new Array(64).fill(null);
    for (const p of pieces) grid[p.r * 8 + p.c] = p;
    const blocked = new Set(obst.map((o) => o.r * 8 + o.c));
    const shielded = new Set((shields || []).map((s) => s.r * 8 + s.c));
    const lr = lavaRing || 0;
    const isLava = (rr, cc) => lr > 0 && (rr < lr || rr > 7 - lr || cc < lr || cc > 7 - lr);
    const p = grid[r * 8 + c];
    if (!p) return [];
    const at = (rr, cc) => grid[rr * 8 + cc];
    const hit = (t) => t.color !== p.color && !shielded.has(t.r * 8 + t.c);
    const ok = (rr, cc) => inb(rr, cc) && !isLava(rr, cc) && !blocked.has(rr * 8 + cc) && (!at(rr, cc) || hit(at(rr, cc)));
    const out = [], seen = new Set();
    const pushU = (rr, cc) => { const k = rr * 8 + cc; if (!seen.has(k)) { seen.add(k); out.push([rr, cc]); } };
    if (p.berserk) {
      for (const [dr, dc] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) if (ok(r + dr, c + dc)) pushU(r + dr, c + dc);
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        let rr = r + dr, cc = c + dc;
        while (inb(rr, cc) && !blocked.has(rr * 8 + cc) && !isLava(rr, cc)) {
          const t = at(rr, cc);
          if (t) { if (hit(t)) pushU(rr, cc); break; }
          pushU(rr, cc); rr += dr; cc += dc;
        }
      }
      return out;
    }
    if (p.kind === 'P') {
      const d = p.color === 'w' ? -1 : 1, start = p.color === 'w' ? 6 : 1;
      if (inb(r + d, c) && !isLava(r + d, c) && !at(r + d, c) && !blocked.has((r + d) * 8 + c)) {
        out.push([r + d, c]);
        if (r === start && !isLava(r + 2 * d, c) && !at(r + 2 * d, c) && !blocked.has((r + 2 * d) * 8 + c)) out.push([r + 2 * d, c]);
      }
      for (const dc of [-1, 1]) { const t = inb(r + d, c + dc) && at(r + d, c + dc); if (t && !isLava(r + d, c + dc) && hit(t)) out.push([r + d, c + dc]); }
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
        while (inb(rr, cc) && !blocked.has(rr * 8 + cc) && !isLava(rr, cc)) {
          const t = at(rr, cc);
          if (t) { if (hit(t)) out.push([rr, cc]); break; }
          out.push([rr, cc]); rr += dr; cc += dc;
        }
      }
    }
    return out;
  }
  window.CW = Object.assign(window.CW || {}, { legalMoves });
})();

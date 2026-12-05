'use strict';
// Nezavisan QR dekoder (bajt-rezim, L/M, v1-10) za testove i e2e: drugi put kroz standard, ne deli kod sa predaja/qr.js osim tabele blokova.
const assert = require('node:assert');
const Q = require('../predaja/qr');
// ------------------------------------------------------------ nezavisan dekoder (drugi put kroz standard)
const EXP = [], LOG = [];
{ let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = x << 1; if (x > 255) x ^= 285; } }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
function sindromiNula(blok, ec) { // c(a^i) = 0 za i = 0..ec-1
  for (let i = 0; i < ec; i++) { let s = 0; for (const c of blok) s = mul(s, EXP[i]) ^ c; if (s) return false; }
  return true;
}
function validniFormati() { // 32 BCH(15,5) reci, deljenjem bit po bit
  const out = {};
  for (let d = 0; d < 32; d++) {
    let r = d << 10;
    for (let b = 14; b >= 10; b--) if (r & (1 << b)) r ^= 0b10100110111 << (b - 10);
    out[((d << 10) | r) ^ 0b101010000010010] = d;
  }
  return out;
}
function dekodiraj(mat) {
  const n = mat.length, v = (n - 17) / 4;
  assert.ok(Number.isInteger(v) && v >= 1, 'velicina');
  const tamno = (r, c) => mat[r][c] === true;
  // tragaci: centar 3x3 tamno, prsten tamno, unutra svetlo
  for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
      const ivica = r === 0 || r === 6 || c === 0 || c === 6, centar = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      assert.strictEqual(tamno(r0 + r, c0 + c), ivica || centar, `tragac ${r0},${c0}`);
    }
  }
  // format: prva kopija (oko gornjeg levog), MSB prvi
  const p1 = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]]; // [red, kol], bit 14 -> 0
  const p2 = []; for (let r = n - 1; r >= n - 7; r--) p2.push([r, 8]); for (let c = n - 8; c < n; c++) p2.push([8, c]); // bit 14 dole levo
  const procitaj = (poz) => poz.reduce((a, [r, c]) => (a << 1) | (tamno(r, c) ? 1 : 0), 0);
  const F = validniFormati(), f1 = procitaj(p1), f2 = procitaj(p2);
  assert.ok(f1 in F, 'prva kopija formata nije BCH rec');
  assert.strictEqual(f1, f2, 'dve kopije formata se razlikuju');
  assert.ok(tamno(n - 8, 8), 'tamni modul');
  const nivo = ['M', 'L', 'H', 'Q'][F[f1] >> 3], maska = F[f1] & 7;
  // mapa funkcijskih modula, sklopljena nezavisno
  const fn = Array.from({ length: n }, () => Array(n).fill(false));
  const oblast = (r0, c0, h, w) => { for (let r = r0; r < r0 + h; r++) for (let c = c0; c < c0 + w; c++) if (r >= 0 && c >= 0 && r < n && c < n) fn[r][c] = true; };
  oblast(0, 0, 9, 9); oblast(0, n - 8, 9, 8); oblast(n - 8, 0, 8, 9);
  if (v >= 2) {
    const k = Math.floor(v / 7) + 2, kraj = n - 7, korak = k === 2 ? kraj - 6 : Math.ceil((kraj - 6) / (k - 1) / 2) * 2;
    const poz = [6]; for (let i = k - 1; i >= 1; i--) poz.splice(1, 0, kraj - (k - 1 - i) * korak);
    poz.sort((a, b) => a - b);
    for (const r of poz) for (const c of poz) { if (fn[r][c]) continue; oblast(r - 2, c - 2, 5, 5); }
  }
  oblast(6, 0, 1, n); oblast(0, 6, n, 1); // tajming posle poravnanja
  if (v >= 7) { oblast(0, n - 11, 6, 3); oblast(n - 11, 0, 3, 6); }
  // cik-cak citanje, maska unazad
  const maske = [(r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0];
  const biti = []; let gore = true;
  for (let c = n - 1; c > 0; c -= 2) {
    if (c === 6) c--;
    const redovi = [...Array(n).keys()]; if (gore) redovi.reverse();
    for (const r of redovi) for (const cc of [c, c - 1]) if (!fn[r][cc]) biti.push((tamno(r, cc) ? 1 : 0) ^ (maske[maska](r, cc) ? 1 : 0));
    gore = !gore;
  }
  const reci = []; for (let i = 0; i + 8 <= biti.length; i += 8) reci.push(parseInt(biti.slice(i, i + 8).join(''), 2));
  // razdvajanje blokova
  const [ec, b1, d1, b2, d2] = Q.TABELA[nivo][v];
  const bl = []; for (let i = 0; i < b1 + b2; i++) bl.push({ d: [], e: [], nd: i < b1 ? d1 : d2 });
  let k = 0;
  for (let i = 0; i < Math.max(d1, d2); i++) for (const b of bl) if (i < b.nd) b.d.push(reci[k++]);
  for (let i = 0; i < ec; i++) for (const b of bl) b.e.push(reci[k++]);
  for (const b of bl) assert.ok(sindromiNula([...b.d, ...b.e], ec), 'RS sindromi nisu nula');
  const pod = bl.flatMap((b) => b.d);
  const tok = pod.map((x) => x.toString(2).padStart(8, '0')).join('');
  assert.strictEqual(tok.slice(0, 4), '0100', 'bajt-rezim');
  const duz = parseInt(tok.slice(4, v < 10 ? 12 : 20), 2), start = v < 10 ? 12 : 20;
  const bajt = []; for (let i = 0; i < duz; i++) bajt.push(parseInt(tok.slice(start + 8 * i, start + 8 * i + 8), 2));
  return { tekst: Buffer.from(bajt).toString('utf8'), verzija: v, nivo, maska };
}


// SVG iz Q.uSvg -> matrica (tiha zona 4)
function izSvg(svg) {
  const uk = +/viewBox="0 0 ([0-9]+) /.exec(svg)[1], n = uk - 8;
  const m = Array.from({ length: n }, () => Array(n).fill(false));
  for (const [, x, y] of svg.matchAll(/M([0-9]+),([0-9]+)h1v1h-1z/g)) m[+y - 4][+x - 4] = true;
  return m;
}
module.exports = { dekodiraj, izSvg };

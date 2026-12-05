'use strict';
/* cad-lab · QR kod (ISO/IEC 18004), cist JS, bez zavisnosti.
 *
 * Obim (namerno uzak): bajt-rezim (UTF-8), nivoi zastite L i M, verzije 1–10 (do 213 bajtova na M).
 * To pokriva link do studija sa indeksom i vezbom (~60–120 znakova). Maska se bira po cetiri
 * kaznena pravila standarda.
 *
 * Proveravano u tests/qr.test.js: Reed–Solomon prema poznatom primeru "HELLO WORLD" 1-M,
 * format i verzija prema poznatim konstantama, i povratno citanje nezavisnim dekoderom.
 * Granica: citanje pravom kamerom telefona nije automatski provereno na ovom telu.
 *
 * Radi u Node-u (tools/qr-listic.js) i u pregledacu (bundle).
 */

// [ecPoBloku, blokovaG1, podatakaG1, blokovaG2, podatakaG2] po verziji 1..10
const TABELA = {
  L: [null, [7, 1, 19, 0, 0], [10, 1, 34, 0, 0], [15, 1, 55, 0, 0], [20, 1, 80, 0, 0], [26, 1, 108, 0, 0],
    [18, 2, 68, 0, 0], [20, 2, 78, 0, 0], [24, 2, 97, 0, 0], [30, 2, 116, 0, 0], [18, 2, 68, 2, 69]],
  M: [null, [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0],
    [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]],
};
const EC_BITI = { L: 1, M: 0 };
const PORAVNANJE = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const MAX_VERZIJA = 10;

// ------------------------------------------------------------ GF(256), polinom 0x11D
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
(function () { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; })();
const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function generator(n) { // (x - a^0)(x - a^1)...(x - a^(n-1)), koeficijenti od najviseg stepena
  let g = [1];
  for (let i = 0; i < n; i++) {
    const r = new Array(g.length + 1).fill(0);
    for (let j = 0; j < g.length; j++) { r[j] ^= g[j]; r[j + 1] ^= gfMul(g[j], EXP[i]); }
    g = r;
  }
  return g;
}
function rsOstatak(podaci, n) {
  const g = generator(n), r = new Array(n).fill(0);
  for (const b of podaci) {
    const f = b ^ r.shift(); r.push(0);
    if (f) for (let j = 0; j < n; j++) r[j] ^= gfMul(g[j + 1], f);
  }
  return r;
}

// ------------------------------------------------------------ kapacitet
function sirovihBita(v) { // broj modula za podatke+EC posle svih funkcijskih sara
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) { const na = Math.floor(v / 7) + 2; r -= (25 * na - 10) * na - 55; if (v >= 7) r -= 36; }
  return r;
}
function podatakaKodnih(v, nivo) { const t = TABELA[nivo][v]; return t[1] * t[2] + t[3] * t[4]; }
function kapacitetBajtova(v, nivo) { return Math.floor((podatakaKodnih(v, nivo) * 8 - 4 - (v < 10 ? 8 : 16)) / 8); }

function utf8(s) {
  if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(s));
  return Array.from(Buffer.from(s, 'utf8'));
}

// ------------------------------------------------------------ kodne reci
function kodneReci(bajtovi, v, nivo) {
  const biti = [];
  const dodaj = (val, n) => { for (let i = n - 1; i >= 0; i--) biti.push((val >>> i) & 1); };
  dodaj(4, 4); dodaj(bajtovi.length, v < 10 ? 8 : 16);
  for (const b of bajtovi) dodaj(b, 8);
  const kap = podatakaKodnih(v, nivo) * 8;
  dodaj(0, Math.min(4, kap - biti.length));
  while (biti.length % 8) biti.push(0);
  const podaci = [];
  for (let i = 0; i < biti.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | biti[i + j]; podaci.push(b); }
  for (let p = 0xec; podaci.length < kap / 8; p ^= 0xec ^ 0x11) podaci.push(p);
  return podaci;
}
function prepleti(podaci, v, nivo) {
  const [ec, b1, d1, b2, d2] = TABELA[nivo][v];
  const blokovi = []; let k = 0;
  for (let i = 0; i < b1 + b2; i++) { const n = i < b1 ? d1 : d2; const d = podaci.slice(k, k + n); k += n; blokovi.push({ d, e: rsOstatak(d, ec) }); }
  const out = [], maxD = Math.max(d1, d2);
  for (let i = 0; i < maxD; i++) for (const b of blokovi) if (i < b.d.length) out.push(b.d[i]);
  for (let i = 0; i < ec; i++) for (const b of blokovi) out.push(b.e[i]);
  return out;
}

// ------------------------------------------------------------ BCH format i verzija
function formatBiti(nivo, maska) {
  const d = (EC_BITI[nivo] << 3) | maska; let r = d;
  for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
  return ((d << 10) | r) ^ 0x5412;
}
function verzijaBiti(v) {
  let r = v;
  for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
  return (v << 12) | r;
}

const MASKE = [
  (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

// ------------------------------------------------------------ matrica
function osnovnaMatrica(v) {
  const n = 17 + 4 * v;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const fn = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = c; fn[y][x] = true; } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); } // tajming
  const trazilo = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); } };
  trazilo(3, 3); trazilo(n - 4, 3); trazilo(3, n - 4);
  const pa = PORAVNANJE[v];
  for (const ay of pa) for (const ax of pa) {
    if ((ax === 6 && ay === 6) || (ax === 6 && ay === pa[pa.length - 1]) || (ay === 6 && ax === pa[pa.length - 1])) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  upisiFormat(m, fn, n, 0, 'M'); // rezervacija; prava vrednost posle izbora maske
  if (v >= 7) { const b = verzijaBiti(v); for (let i = 0; i < 18; i++) { const c = ((b >>> i) & 1) === 1, a = n - 11 + (i % 3), bb = Math.floor(i / 3); set(a, bb, c); set(bb, a, c); } }
  return { n, m, fn };
}
function upisiFormat(m, fn, n, maska, nivo) {
  const b = formatBiti(nivo, maska), bit = (i) => ((b >>> i) & 1) === 1;
  const set = (x, y, c) => { m[y][x] = c; fn[y][x] = true; };
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
  set(8, n - 8, true); // tamni modul
}
function upisiPodatke(m, fn, n, reci) {
  let i = 0; const ukupno = reci.length * 8;
  for (let desno = n - 1; desno >= 1; desno -= 2) {
    if (desno === 6) desno = 5;
    const nagore = ((desno + 1) & 2) === 0;
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) {
      const x = desno - j, y = nagore ? n - 1 - k : k;
      if (fn[y][x]) continue;
      m[y][x] = i < ukupno ? ((reci[i >>> 3] >>> (7 - (i & 7))) & 1) === 1 : false;
      i++;
    }
  }
}
function primeniMasku(m, fn, n, maska) {
  const f = MASKE[maska];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fn[y][x] && f(x, y)) m[y][x] = !m[y][x];
}
function kazna(m, n) {
  let p = 0;
  const linija = (get) => {
    let run = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && get(i) === get(i - 1)) run++;
      else { if (run >= 5) p += 3 + (run - 5); run = 1; }
    }
    const s = Array.from({ length: n }, (_, i) => (get(i) ? '1' : '0')).join('');
    const pad = '0000' + s + '0000';
    for (const uzorak of ['00001011101', '10111010000']) { let k = pad.indexOf(uzorak); while (k !== -1) { p += 40; k = pad.indexOf(uzorak, k + 1); } }
  };
  for (let y = 0; y < n; y++) linija((x) => m[y][x]);
  for (let x = 0; x < n; x++) linija((y) => m[y][x]);
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3; }
  let tamnih = 0; for (const r of m) for (const c of r) if (c) tamnih++;
  const uk = n * n;
  p += (Math.ceil(Math.abs(tamnih * 20 - uk * 10) / uk) - 1) * 10;
  return p;
}

/** napravi(tekst, {nivo:'M', verzija?, maska?}) -> {verzija, nivo, maska, n, moduli: boolean[y][x]} */
function napravi(tekst, opts = {}) {
  const nivo = opts.nivo || 'M';
  if (!TABELA[nivo]) throw new Error(`qr: nivo ${nivo} nije podrzan (L, M)`);
  const bajtovi = utf8(String(tekst));
  let v = opts.verzija || 1;
  while (v <= MAX_VERZIJA && kapacitetBajtova(v, nivo) < bajtovi.length) { if (opts.verzija) break; v++; }
  if (v > MAX_VERZIJA || kapacitetBajtova(v, nivo) < bajtovi.length) throw new Error(`qr: ${bajtovi.length} B ne staje u verziju <= ${MAX_VERZIJA}-${nivo}`);
  const reci = prepleti(kodneReci(bajtovi, v, nivo), v, nivo);
  let naj = null;
  for (let maska = 0; maska < 8; maska++) {
    if (opts.maska !== undefined && opts.maska !== maska) continue;
    const { n, m, fn } = osnovnaMatrica(v);
    upisiPodatke(m, fn, n, reci); primeniMasku(m, fn, n, maska); upisiFormat(m, fn, n, maska, nivo);
    const k = kazna(m, n);
    if (!naj || k < naj.kazna) naj = { verzija: v, nivo, maska, n, moduli: m, kazna: k };
  }
  return naj;
}

/** uSvg(qr, {modul:4, tiha:4, boja}) -> SVG tekst; tiha zona od 4 modula po standardu */
function uSvg(qr, opts = {}) {
  const tiha = opts.tiha === undefined ? 4 : opts.tiha, uk = qr.n + 2 * tiha, mod = opts.modul || 4;
  let d = '';
  for (let y = 0; y < qr.n; y++) for (let x = 0; x < qr.n; x++) if (qr.moduli[y][x]) d += `M${x + tiha},${y + tiha}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${uk} ${uk}" width="${uk * mod}" height="${uk * mod}" shape-rendering="crispEdges" role="img"${opts.naslov ? ` aria-label="${String(opts.naslov).replace(/"/g, '&quot;')}"` : ''}>` +
    `<rect width="${uk}" height="${uk}" fill="#fff"/><path d="${d}" fill="${opts.boja || '#000'}"/></svg>`;
}

module.exports = { napravi, uSvg, kapacitetBajtova, sirovihBita, podatakaKodnih, rsOstatak, formatBiti, verzijaBiti, kodneReci, prepleti, TABELA, PORAVNANJE, MAX_VERZIJA };

'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Q = require('../predaja/qr');

// ------------------------------------------------------------ poznati vektori (spoljni izvori)
test('RS: "HELLO WORLD" 1-M daje poznatih 10 EC reci', () => {
  const podaci = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
  assert.deepStrictEqual(Q.rsOstatak(podaci, 10), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
});

test('format: svih 16 reci za L i M odgovara tabeli standarda', () => {
  const L = ['111011111000100', '111001011110011', '111110110101010', '111100010011101', '110011000101111', '110001100011000', '110110001000001', '110100101110110'];
  const M = ['101010000010010', '101000100100101', '101111001111100', '101101101001011', '100010111111001', '100000011001110', '100111110010111', '100101010100000'];
  for (let k = 0; k < 8; k++) {
    assert.strictEqual(Q.formatBiti('L', k), parseInt(L[k], 2), `L maska ${k}`);
    assert.strictEqual(Q.formatBiti('M', k), parseInt(M[k], 2), `M maska ${k}`);
  }
});

test('verzija: BCH reci za 7..10 odgovaraju tabeli standarda', () => {
  assert.strictEqual(Q.verzijaBiti(7), 0x07c94);
  assert.strictEqual(Q.verzijaBiti(8), 0x085bc);
  assert.strictEqual(Q.verzijaBiti(9), 0x09a99);
  assert.strictEqual(Q.verzijaBiti(10), 0x0a4d3);
});

test('kapacitet: tabela blokova slaze se sa brojem modula i poznatim kapacitetima', () => {
  const ukupno = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
  const ostatak = [0, 0, 7, 7, 7, 7, 7, 0, 0, 0, 0];
  for (let v = 1; v <= 10; v++) {
    assert.strictEqual(Math.floor(Q.sirovihBita(v) / 8), ukupno[v], `v${v} ukupno`);
    assert.strictEqual(Q.sirovihBita(v) % 8, ostatak[v], `v${v} ostatak bita`);
    for (const nivo of ['L', 'M']) {
      const [ec, b1, , b2] = Q.TABELA[nivo][v];
      assert.strictEqual(Q.podatakaKodnih(v, nivo) + ec * (b1 + b2), ukupno[v], `v${v}-${nivo}`);
    }
  }
  const M = { 1: 14, 2: 26, 3: 42, 4: 62, 5: 84, 10: 213 }, L = { 1: 17, 2: 32, 5: 106, 10: 271 };
  for (const v in M) assert.strictEqual(Q.kapacitetBajtova(+v, 'M'), M[v]);
  for (const v in L) assert.strictEqual(Q.kapacitetBajtova(+v, 'L'), L[v]);
});

const { dekodiraj, izSvg } = require('./qr-dekoder');

test('povratno citanje: verzije 1..10, oba nivoa, svih 8 maski', () => {
  const uzorci = ['A', 'HELLO WORLD', 'https://example.org/cad-lab/studio/?indeks=2024%2F0123&vezba=V05',
    'Ćevapi i šljivovica — ŠĐČĆŽ', 'x'.repeat(84), 'y'.repeat(150), 'z'.repeat(213)];
  for (const t of uzorci) for (const nivo of ['L', 'M']) {
    if (Buffer.byteLength(t) > Q.kapacitetBajtova(10, nivo)) continue;
    for (let maska = 0; maska < 8; maska++) {
      const qr = Q.napravi(t, { nivo, maska });
      const d = dekodiraj(qr.moduli);
      assert.strictEqual(d.tekst, t); assert.strictEqual(d.nivo, nivo); assert.strictEqual(d.maska, maska);
      assert.strictEqual(d.verzija, qr.verzija);
    }
  }
  // izbor verzije: najmanja koja prima tekst
  assert.strictEqual(Q.napravi('x'.repeat(14)).verzija, 1);
  assert.strictEqual(Q.napravi('x'.repeat(15)).verzija, 2);
  assert.strictEqual(Q.napravi('x'.repeat(213)).verzija, 10);
  assert.throws(() => Q.napravi('x'.repeat(214)), /ne staje/);
});

test('SVG: tiha zona 4 modula, samo tamni moduli u putanji', () => {
  const qr = Q.napravi('V01');
  const s = Q.uSvg(qr, { modul: 3 });
  assert.match(s, /viewBox="0 0 29 29"/);
  const tamnih = qr.moduli.flat().filter(Boolean).length;
  assert.strictEqual((s.match(/h1v1h-1z/g) || []).length, tamnih);
});

test('listic: QR nosi link koji studio cita kao isti indeks i vezbu; zadatak po indeksu', () => {
  const L = require('../tools/qr-listic');
  const sp = L.procitajSpisak('# grupa A\n2024/0123;V05\n\n2023/0042, v12 \n2022/7\n', 'V01');
  assert.deepStrictEqual(sp, [{ indeks: '2024/0123', vezba: 'V05' }, { indeks: '2023/0042', vezba: 'v12' }, { indeks: '2022/7', vezba: 'V01' }]);
  sp[1].vezba = 'V12';
  const baza = 'https://example.org/cad-lab/studio/index.html';
  const { html, listici } = L.stranica(sp, baza);
  assert.strictEqual(listici.length, 3);
  for (let i = 0; i < sp.length; i++) {
    const d = dekodiraj(listici[i].qr.moduli);
    assert.strictEqual(d.tekst, listici[i].url);
    const u = new URL(d.tekst);
    assert.strictEqual(u.searchParams.get('indeks'), sp[i].indeks);
    assert.strictEqual(u.searchParams.get('vezba'), sp[i].vezba);
    assert.strictEqual(u.origin + u.pathname, baza);
  }
  // razliciti indeksi -> razliciti zadaci na listicu (parametri po indeksu)
  const a = L.listic({ indeks: '2024/0001', vezba: 'V05' }, baza, { naslov: 't' }).html;
  const b = L.listic({ indeks: '2024/0002', vezba: 'V05' }, baza, { naslov: 't' }).html;
  const svgZad = (h) => /<div class="zad">([\s\S]*?)<\/div>/.exec(h)[1].replace(/indeks [^<]*/, '');
  assert.notStrictEqual(svgZad(a), svgZad(b));
  assert.ok(!/SHA-?256|[0-9a-f]{64}/i.test(html), 'listic za studente bez heseva');
  assert.throws(() => L.listic({ indeks: 'x', vezba: 'V99' }, baza, {}), /nepoznata vezba/);
});

'use strict';
// F40 (08.12.2026, posle prvog casa i nezavisne provere F38/F39):
//  - R12 DXF pise slova van ASCII kao \U+XXXX (do sada "?": "Špadijer" -> "?padijer", pa je alat za ocenjivanje
//    16 od 64 predaja sa casa oznacio kao GRESKA); citac vraca slovo; stari paketi sa "?" vise nisu greska
//  - alat za ocenjivanje uz poene pise pokrivenost i visak (0 poena nije isto sto i prazan crtez)
//  - zicanje u studiju: stari otisak predaje, kartica ocene na telefonu, raspored za polozen telefon
// Ponasanje u pregledacu proverava samoproba (studio/proba.js, korak F40): node tools/e2e-studio.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const DXF = require('../core/dxf');
const PK = require('../predaja/cadpack');
const KT = require('../predaja/kote');

const koren = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(koren, rel), 'utf8').replace(/\r\n/g, '\n');

// izmisljeno ime sa svih pet nasih slova, malim i velikim
const IME = 'Šćepan Čvoržić-Đurđev';
const kvadrat = () => [[0, 0, 40, 0], [40, 0, 40, 20], [40, 20, 0, 20], [0, 20, 0, 0]].map(([x1, y1, x2, y2], i) => (
  { id: i + 1, type: 'LINE', layer: 'VIDLJIVE', pogled: 'nacrt', p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 } }));
const paket = (ime) => PK.sastavi({ indeks: '125/26', vezba: 'V01', ime, ent: kvadrat(), dnevnik: '', kreirano: '2026-12-08T08:00:00.000Z', sesija: 'test' });

/** Isti paket kakav je pisao studio pre F40: slova van ASCII u DXF-u su "?"; manifest je ponovo potpisan. */
function stariPaket(ime, imeUDxf) {
  const p = JSON.parse(paket(ime).tekst);
  const stariDxf = p.delovi['crtez.dxf'].replace(/\\U\+[0-9A-F]{4}/g, '?');
  p.delovi['crtez.dxf'] = imeUDxf == null ? stariDxf : stariDxf.replace(String(ime).replace(/[^\x20-\x7E]/g, '?'), imeUDxf);
  const d = p.manifest.delovi.find((x) => x.ime === 'crtez.dxf');
  d.sha256 = PK.sha256(p.delovi['crtez.dxf']); d.bajtova = PK.utf8(p.delovi['crtez.dxf']).length;
  p.manifest_sha256 = PK.sha256(PK.kanonski(p.manifest));
  return JSON.stringify(p);
}

test('f40 DXF: slova van ASCII idu kao \\U+XXXX, fajl ostaje ASCII, citac vraca isto ime', () => {
  const dxf = DXF.entitiesToDxf({ entities: [], layers: {}, zaglavlje: PK.zaglavljePaketa('125/26', 'V01', IME) });
  assert.ok(/^[\x09\x0A\x0D\x20-\x7E]*$/.test(dxf), 'R12 DXF je cist ASCII');
  assert.ok(dxf.includes('\\U+0160\\U+0107epan \\U+010Cvor\\U+017Ei\\U+0107-\\U+0110ur\\U+0111ev'), 'Š ć Č ž Đ đ kao \\U+XXXX');
  assert.ok(!/\?epan|\?vor/.test(dxf), 'nema "?" umesto slova');
  const ins = DXF.parseDxfDoc(dxf).entities.find((e) => e.type === 'INSERT' && e.blok === 'ZAGLAVLJE');
  const polja = Object.fromEntries(ins.atributi.map((a) => [a.oznaka, a.text]));
  assert.equal(polja.IME, IME);
  assert.equal(polja.INDEKS, '125/26');
  // ASCII tekst se ne menja ni za bajt (DXF bez nasih slova ostaje isti kao pre)
  const ascii = DXF.entitiesToDxf({ entities: [], layers: {}, zaglavlje: PK.zaglavljePaketa('125/26', 'V01', 'Petar Petrovic') });
  assert.ok(!ascii.includes('\\U+') && ascii.includes('Petar Petrovic'));
});

test('f40 DXF: kontrolni znak ostaje "?", novi red postaje razmak; \\U+2205 iz AutoCAD-a se cita kao znak precnika', () => {
  const dxf = DXF.entitiesToDxf({ entities: [], layers: {}, zaglavlje: PK.zaglavljePaketa('1/26', 'V01', 'A\u0007B\nC') });
  assert.ok(dxf.includes('A?B C'));
  const z = KT.zamenaTeksta('∅10');
  assert.deepEqual({ broj: z.broj, precnik: z.precnik }, { broj: 10, precnik: true });
  assert.equal(KT.zamenaTeksta('\\U+2205<>').precnik, true, 'sirov zapis i dalje vazi');
});

test('f40 paket: ime sa š/ć/č prolazi proveru (crtez.dxf = crtez.json)', () => {
  const r = PK.proveri(paket(IME).tekst);
  assert.deepEqual(r.greske, []);
  assert.equal(r.ispravan, true);
  assert.equal(r.zaglavlje.polja.IME, IME);
});

test('f40 paket pre 08.12.2026: "?" umesto slova nije greska; stvarno drugo ime i dalje jeste', () => {
  const stari = stariPaket(IME);
  assert.ok(JSON.parse(stari).delovi['crtez.dxf'].includes('??epan ?vor?i?-?ur?ev'), 'proba stvarno nosi stari zapis');
  const r = PK.proveri(stari);
  assert.deepEqual(r.greske, [], 'stari zapis imena je isti tekst');
  assert.equal(r.ispravan, true);
  // ime koje se stvarno razlikuje (jedno slovo) ostaje greska
  const drugo = PK.proveri(stariPaket(IME, '??epan ?vor?i?-?ur?ic'));
  assert.equal(drugo.ispravan, false);
  assert.ok(drugo.greske.some((g) => /atribut IME u crtez\.dxf/.test(g)), drugo.greske.join(' | '));
  // "?" ne pokriva obicno ASCII slovo: "Petar" u json-u, "P?tar" u DXF-u je greska
  const p = JSON.parse(paket('Petar Petrovic').tekst);
  p.delovi['crtez.dxf'] = p.delovi['crtez.dxf'].replace('Petar Petrovic', 'P?tar Petrovic');
  const d = p.manifest.delovi.find((x) => x.ime === 'crtez.dxf');
  d.sha256 = PK.sha256(p.delovi['crtez.dxf']); d.bajtova = PK.utf8(p.delovi['crtez.dxf']).length;
  p.manifest_sha256 = PK.sha256(PK.kanonski(p.manifest));
  assert.equal(PK.proveri(JSON.stringify(p)).ispravan, false);
});

test('f40 alat za ocenjivanje: tabela i CSV nose pokrivenost i visak; nove CSV kolone su na kraju', () => {
  const alat = procitaj('tools/cadpack-proveri.js');
  assert.ok(alat.includes("'pokr %'") && alat.includes("'visak mm'"), 'tabela u terminalu');
  assert.ok(alat.includes("'sumnjiv_sa', 'modus_parova', 'modus_paketa', 'pokrivenost', 'visak_mm', 'prazni_pogledi'];"), 'CSV: stare kolone istim redom, nove na kraju');
});

test('f40 zicanje studija: stari otisak predaje, kartica ocene na malom ekranu, polozen telefon', () => {
  const app = procitaj('studio/app.js'), css = procitaj('studio/studio.css'), proba = procitaj('studio/proba.js');
  // otisak: novi nosi nedelju 0, stari je isti bez nje; potvrda i ponovno slanje porede oba
  assert.match(app, /function potpisCrteza\(\) \{\s*const s = JSON\.stringify\(\[S\.vezba, SL\.kljucIndeksa\(S\.indeks\), S\.ime, S\.ent, nedelja0ZaPaket\(\)\]\);\s*return otisakTeksta\(s\);/);
  assert.match(app, /function potpisCrtezaStari\(\) \{\s*return otisakTeksta\(JSON\.stringify\(\[S\.vezba, SL\.kljucIndeksa\(S\.indeks\), S\.ime, S\.ent\]\)\);/);
  assert.ok(app.includes('const ista = !!pt && (pt === uzivo || istiPotpis(pt.potpis));'), 'potvrda prijema');   // F79: uzivo moze biti i potvrda fajla
  assert.ok(app.includes('if (ranija && ranija.potpis !== potpis && istiPotpis(ranija.potpis)) ranija.potpis = potpis;'), 'ponovno slanje istog crteza priznaje stari otisak');
  assert.ok(app.includes('const istiPotpis = (p) => !!p && (p === potpisCrteza() || p === potpisCrtezaStari() || p === potpisCrtezaBezRazmereKota());'));   // F78: i otisak pre razmere kota
  assert.ok(!app.includes('pt.potpis === potpisCrteza()'), 'potvrda se vise ne poredi samo sa novim otiskom');
  // kartica: objasnjenje je <details>, klik na njega ne zatvara karticu, crtez se uklapa u slobodan deo platna
  assert.ok(app.includes("const MALI_EKRAN = '(max-width: 760px), (max-height: 500px)';"));
  assert.ok(app.includes('<details class="ocena-napomena"${matchMedia(MALI_EKRAN).matches ? \'\' : \' open\'}>'));
  assert.ok(app.includes("closest('.ocena-napomena')) return;"));
  assert.match(app, /function uklopiUzKarticu\(\) \{[\s\S]*?kw \* kh < 0\.2 \* pw \* ph\) return false;[\s\S]*?zumOkvir\(a, b, c, d, uvlaka\);/);
  assert.match(app, /el\.hidden = false;[\s\S]{0,260}uklopiUzKarticu\(\);\n    crtaj\(\);/, 'Proveri uklapa crtez posle prikaza kartice');
  // stil: uspravan telefon ima nizu karticu; polozen telefon ima svoj raspored posle pravila za uzak ekran
  const uzak = css.indexOf('@media (max-width: 760px)'), nizak = css.indexOf('@media (max-height: 500px)');
  assert.ok(uzak > 0 && nizak > uzak, 'pravilo za nizak ekran dolazi posle pravila za uzak');
  assert.match(css.slice(uzak, nizak), /\.ocena \{[^}]*max-height: 45%;/);
  const blok = css.slice(nizak, css.indexOf('\n}\n', nizak));
  for (const deo of ['.traka { flex-wrap: nowrap;', '.istorija { height: 1.25em;', '.komandna { flex-wrap: nowrap;', '.upit { flex: 0 1 auto;',
    '.zadatak { position: absolute; left: auto; right: 0; top: 0; bottom: 0;', '.ocena { left: auto; right: 6px; top: 6px;']) {
    assert.ok(blok.includes(deo), 'nizak ekran: ' + deo);
  }
  assert.ok(proba.includes("ok('F40: stari otisak predaje važi za nemenjan crtež;"), 'samoproba ima korak F40');
});

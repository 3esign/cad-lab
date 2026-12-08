'use strict';
// F47: vezba V20 — osnova vikendice 8 × 5 m u centimetrima (ravna vezba, iste mere za sve).
// Jedinica po vezbi: studio pise "cm", zaglavlje je 10 puta vece, crtez.json i DXF nose centimetre; ostale vezbe ostaju u mm.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const K = require('../studio/komande.js');
const MR = require('../studio/mere.js');
const RV = require('../katalog/vezbe-ravne.js');
const G = require('../katalog/grader.js');
const PK = require('../predaja/cadpack.js');
const DXF = require('../core/dxf.js');
const R = require('../studio/razmera.js');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

function studio() {
  const S = { ent: [], undo: [], nextId: 1, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: { x: 0, y: 0 }, ortho: false, kom: null };
  const trag = { dnevnik: [], poruke: [] };
  const M = K.motor(S, { zapisi: (ev, d) => trag.dnevnik.push({ ev, ...d }), poruka: (t) => trag.poruke.push(t), sacuvaj() {}, zum() {}, tolerancija: () => 6 });
  const mera = (z) => { const p = MR.tacka(M.mere(), null, z); assert.ok(p, 'mera daje tacku: ' + JSON.stringify(z)); M.tacka(p, 'mera'); };
  return { S, M, trag, mera };
}

/** Koraci sa strane uputstva (studio/uputstva/Vezba_20_vikendica.html), istim redom; k = 1 crta u cm, k = 10 u mm. */
function nacrtajVikendicu(k = 1) {
  const st = studio(), { M, mera } = st, t = (x, y) => `${x * k},${y * k}`;
  M.predaj('REC'); M.predaj(t(0, 0)); mera({ a: 800 * k, b: 500 * k });              // 1 spoljna ivica zida
  M.predaj('REC'); M.predaj(t(30, 30)); mera({ a: 740 * k, b: 440 * k });             // 2 unutrasnja ivica zida
  M.predaj('L'); M.predaj(t(350, 0)); mera({ a: 30 * k, b: 90 }); M.predaj('');       // 3 spaletne vrata
  M.predaj('L'); M.predaj(t(440, 0)); mera({ a: 30 * k, b: 90 }); M.predaj('');
  M.predaj('TR'); M.tacka({ x: 395 * k, y: 0 }, 'dodir'); M.tacka({ x: 395 * k, y: 30 * k }, 'dodir'); M.predaj('');   // 4 otvor vrata
  M.predaj('L'); M.predaj(t(350, 30)); mera({ a: 90 * k, b: 90 }); M.predaj('');      // 5 krilo vrata
  M.predaj('A'); M.predaj('C'); M.predaj(t(350, 30)); M.predaj(t(440, 30)); M.predaj(t(350, 120));   // 6 luk otvaranja
  M.predaj('L'); M.predaj(t(325, 470)); mera({ a: 30 * k, b: 90 }); M.predaj('');     // 7 prozor: spaletne i staklo
  M.predaj('L'); M.predaj(t(475, 470)); mera({ a: 30 * k, b: 90 }); M.predaj('');
  M.predaj('L'); M.predaj(t(325, 485)); mera({ a: 150 * k, b: 0 }); M.predaj('');
  return st;
}

test('f47: V20 je ravna vezba u cm; V00 i dalje u mm; oznaka je oblika koji server prima', () => {
  const v = RV.nadjiRavnu('V20');
  assert.ok(v && v.ravna && v.jedinica === 'cm' && v.razmeraZaglavlja === 10);
  assert.deepEqual(RV.RAVNE.map((x) => x.id), ['V00', 'V18', 'V20']);   // F53: V18 je vezba izbora (scena, bez crtanja)
  for (const x of RV.RAVNE) assert.match(x.id, /^V\d{2}$/, 'server predaja prima samo V + dve cifre');
  assert.equal(RV.jedinicaVezbe('V20'), 'cm'); assert.equal(RV.jedinicaVezbe('V00'), 'mm'); assert.equal(RV.jedinicaVezbe('V05'), 'mm'); assert.equal(RV.jedinicaVezbe('nema'), 'mm');
  assert.equal(RV.razmeraZaglavlja('V20'), 10); assert.equal(RV.razmeraZaglavlja('V00'), 1); assert.equal(RV.razmeraZaglavlja('V05'), 1);
  // 8 × 5 m = 40 m², kao u zadatku semestra i u lekcijama (isti brojevi kao kalkulator razmere)
  assert.equal(v.crtez.sirina, R.uJedinice(8, 'cm')); assert.equal(v.crtez.visina, R.uJedinice(5, 'cm'));
  assert.equal(v.crtez.sirina * v.crtez.visina / 1e4, 40);
  // otvor vrata je tacno 90, krilo i poluprecnik luka su ista mera, prozor 150 po sredini zida debljine 30
  const O = RV.ocekivanoRavne(v).pogledi.nacrt, luk = O.lukovi.vidljive[0];
  assert.deepEqual([luk.cx, luk.cy, luk.r], [350, 30, 90]);
  assert.ok(O.vidljive.some((d) => d.x1 === 350 && d.y1 === 30 && d.x2 === 350 && d.y2 === 120), 'krilo vrata duzine 90');
  assert.ok(O.vidljive.some((d) => d.y1 === 485 && d.y2 === 485 && Math.abs(d.x2 - d.x1) === 150), 'staklo prozora na sredini zida');
  const svg = RV.svgRavne(v);
  for (const n of ['800', '500', 'vrata 90', 'prozor 150', 'zid 30', 'R90', '740 × 440']) assert.ok(svg.includes('>' + n + '</text>'), 'mera na listu zadatka: ' + n);
  assert.match(svg, /<path d="M [\d.]+ [\d.]+ A 27 27 0 0 0 [\d.]+ [\d.]+"\/>/, 'luk vrata na listu');
  // V00: list zadatka nije promenjen prelaskom mera u podatke
  const s0 = RV.svgRavne(RV.nadjiRavnu('V00'));
  assert.ok(s0.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 281.6 250.8"'));
  for (const n of ['100', '60', 'Ø30', 'R5', 'R20', '10', '80 × 40']) assert.ok(s0.includes('>' + n + '</text>'), n);
  assert.equal((s0.match(/<text /g) || []).length, 8);
});

test('f47: koraci iz uputstva (dva pravougaonika merama, spaletne, TRIM, krilo, luk, prozor) daju 100', () => {
  const { S, trag } = nacrtajVikendicu();
  const v = RV.nadjiRavnu('V20'), O = RV.ocekivanoRavne(v);
  const r = G.oceni(O.pogledi, PK.predatoIzEntiteta(S.ent));
  assert.equal(r.poeni, 100, JSON.stringify(r.pogledi.nacrt) + '\n' + trag.poruke.join(' | '));
  assert.equal(r.tacno, true);
  assert.equal(S.ent.filter((e) => e.type === 'ARC').length, 1);
  const luk = S.ent.find((e) => e.type === 'ARC');
  assert.deepEqual([luk.center.x, luk.center.y, luk.r], [350, 30, 90]);
  // TRIM je otvorio oba zida tacno izmedju spaletni
  const naY = (y) => S.ent.filter((e) => e.type === 'LINE' && e.p1.y === y && e.p2.y === y).map((e) => [Math.min(e.p1.x, e.p2.x), Math.max(e.p1.x, e.p2.x)]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(naY(0), [[0, 350], [440, 800]]);
  assert.deepEqual(naY(30), [[30, 350], [440, 770]]);
  assert.ok(!trag.poruke.some((p) => /Ne razumem|Nepoznata/.test(p)), trag.poruke.join(' | '));
  // bez luka ili bez prozora ocena nije 100
  assert.ok(G.oceni(O.pogledi, PK.predatoIzEntiteta(S.ent.filter((e) => e.type !== 'ARC'))).poeni < 100);
  assert.ok(G.oceni(O.pogledi, PK.predatoIzEntiteta(S.ent.filter((e) => !(e.type === 'LINE' && e.p1.y === 485)))).poeni < 100);
});

test('f47: isti crtez u milimetrima (sve 10 puta vece) nije tacan, a savet kaze da je jedinica pogresna', () => {
  const { S } = nacrtajVikendicu(10);
  const v = RV.nadjiRavnu('V20'), O = RV.ocekivanoRavne(v), pred = PK.predatoIzEntiteta(S.ent);
  const r = G.oceni(O.pogledi, pred);
  assert.equal(r.tacno, false); assert.ok(r.poeni < 50, 'poeni ' + r.poeni);
  const mo = G.merePogleda(O.pogledi.nacrt), mp = G.merePogleda(pred.nacrt);
  assert.deepEqual([mo.sirina, mo.visina], [800, 500]);
  assert.deepEqual([mp.sirina, mp.visina], [8000, 5000]);
  const savet = RV.savetJedinice(v, mo, mp);
  assert.match(savet, /10 puta veći od zadatka/); assert.match(savet, /crtan u mm, a ova vežba je u cm/); assert.match(savet, /Zid od 8 m se ovde kuca kao 800/);
  assert.match(RV.savetJedinice(v, mo, { sirina: 8, visina: 5 }), /100 puta manji od zadatka: izgleda da je crtan u m/);
  // tacna velicina, drugi oblik i prazno nisu "pogresna jedinica"
  assert.equal(RV.savetJedinice(v, mo, { sirina: 800, visina: 500 }), '');
  assert.equal(RV.savetJedinice(v, mo, { sirina: 8000, visina: 3000 }), '');
  assert.equal(RV.savetJedinice(v, mo, { sirina: 2400, visina: 1500 }), '');
  assert.equal(RV.savetJedinice(v, mo, null), ''); assert.equal(RV.savetJedinice(v, mo, { sirina: 0, visina: 0 }), '');
  // vezba u mm nacrtana u cm: savet bez recenice o zidu od 8 m
  const s0 = RV.savetJedinice(RV.nadjiRavnu('V00'), { sirina: 100, visina: 80 }, { sirina: 10, visina: 8 });
  assert.match(s0, /10 puta manji od zadatka: izgleda da je crtan u cm, a ova vežba je u mm\.$/);
});

test('f47: paket V20 nosi centimetre (crtez.json, $INSUNITS 5) i uvecano zaglavlje; provera paketa prolazi sa 100', () => {
  const { S } = nacrtajVikendicu();
  const p = PK.sastavi({ indeks: '125/26', vezba: 'V20', ime: 'Šćepan Čolić', ent: S.ent, dnevnik: '', kreirano: '2026-12-08T10:00:00.000Z', sesija: 'f47' });
  const paket = JSON.parse(p.tekst), cj = JSON.parse(paket.delovi['crtez.json']), dxf = paket.delovi['crtez.dxf'];
  assert.equal(cj.jedinice, 'cm'); assert.equal(cj.zaglavlje.razmera, 10);
  assert.match(dxf.replace(/\r\n/g, '\n'), /\$INSUNITS\n\s*70\n\s*5\n/);
  assert.equal(paket.manifest.vezba, 'V20');
  const pr = PK.proveri(p.tekst);
  assert.equal(pr.ispravan, true, JSON.stringify(pr.greske));
  assert.equal(pr.ocena.poeni, 100);
  // zaglavlje: 10 puta vece, ispod crteza, citljivo uz kucu od 800
  const zg = DXF.zaglavljeGeometrija(PK.zaglavljePaketa('125/26', 'V20', ''), S.ent);
  assert.deepEqual([zg.sirina, zg.red, zg.visinaTeksta, zg.kolona, zg.uvlaka, zg.razmera], [900, 60, 25, 220, 15, 10]);
  // najniza tacka crteza je -60: okvir luka vrata se racuna kao ceo krug (centar 30, poluprecnik 90), kao i za ostale vezbe
  assert.deepEqual(zg.baza, { x: 0, y: -60 - 150 - 180 });
  assert.equal(zg.visinaTeksta, R.visinaTeksta('cm', 100), 'tekst zaglavlja je 2,5 mm na papiru u 1:100, kao u lekciji');
  const polje = DXF.poljeZaglavlja(zg, 'IME');
  assert.deepEqual([polje.sirina, polje.visina], [900, 60]);
  // u DXF-u je blok zaglavlja iste velicine: tekst visine 25, atributi u koloni 220
  const doc = DXF.parseDxfDoc(dxf);
  const ins = doc.entities.find((e) => e.type === 'INSERT' && e.blok === 'ZAGLAVLJE');
  assert.ok(ins && ins.atributi.length === 3);
  assert.equal(ins.atributi.find((a) => a.oznaka === 'INDEKS').text, '125/26');
  assert.ok(dxf.replace(/\r\n/g, '\n').includes('\n40\n25\n') || /\n\s*40\n\s*25(\.0+)?\n/.test(dxf.replace(/\r\n/g, '\n')), 'visina teksta zaglavlja 25');
});

test('f47: ostale vezbe nisu promenjene — V00 i V01 ostaju u mm, zaglavlje iste velicine, paket bez polja razmera', () => {
  for (const id of ['V00', 'V01']) {
    const z = PK.zaglavljePaketa('125/26', id, '');
    assert.deepEqual(Object.keys(z), ['polja'], id + ': zaglavlje paketa bez novog polja');
    const zg = DXF.zaglavljeGeometrija(z, [{ type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 } }]);
    assert.deepEqual([zg.sirina, zg.red, zg.visinaTeksta, zg.kolona, zg.uvlaka], [90, 6, 2.5, 22, 1.5]);
    assert.deepEqual(zg.baza, { x: 0, y: -15 - 18 });
    assert.equal(zg.polja[0].y, 18 - 6 + (6 - 2.5) / 2);
  }
  const p = PK.sastavi({ indeks: '125/26', vezba: 'V00', ent: [{ id: 'S1', type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, layer: 'VIDLJIVE', pogled: 'nacrt' }], dnevnik: '', kreirano: '2026-12-08T10:00:00.000Z', sesija: 'f47' });
  const paket = JSON.parse(p.tekst);
  assert.equal(JSON.parse(paket.delovi['crtez.json']).jedinice, 'mm');
  assert.match(paket.delovi['crtez.dxf'].replace(/\r\n/g, '\n'), /\$INSUNITS\n\s*70\n\s*4\n/);
  assert.match(DXF.entitiesToDxf([{ type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 1, y: 0 }, layer: '0' }]).replace(/\r\n/g, '\n'), /\$INSUNITS\n\s*70\n\s*4\n/, 'DXF bez podatka o jedinici ostaje u mm');
});

test('f47: zicanje — studio pise jedinicu vezbe, savet o jedinici u kartici ocene, koraci vezbe i linkovi', () => {
  const app = procitaj('studio/app.js');
  assert.ok(app.includes("const jedinica = () => (S.v && S.v.jedinica) || 'mm';"));
  assert.ok(app.includes('${c.y.toFixed(2)} ${jedinica()}${S.snap'), 'koordinate nose jedinicu vezbe');
  assert.ok(app.includes("const savet = razl ? RV.savetJedinice(S.v, mo, mp) : '';"), 'savet o pogresnoj jedinici u kartici Proveri');
  assert.ok(app.includes("${v.poruka || 'Mere su u zadatku.'}"), 'uvodna poruka dolazi iz vezbe');
  assert.ok(app.includes("(S.v.napomena || 'Obriši sve što nije deo zadatka.')"), 'napomena u kartici ocene dolazi iz vezbe');
  assert.match(RV.nadjiRavnu('V00').napomena, /nije deo pločice/); assert.doesNotMatch(RV.nadjiRavnu('V20').napomena, /pločic/);
  assert.ok(app.includes('ctx.fillText(p.natpis, q0.x + zg.uvlaka * V.s, q0.y);'), 'natpis zaglavlja prati razmeru zaglavlja');
  assert.ok(app.includes('const VEZBE = [...RV.RAVNE, ...PROJEKCIJE];'));
  const bundle = procitaj('studio/cadlab.bundle.js');
  assert.ok(bundle.includes("id: 'V20'") && bundle.includes('function savetJedinice(v, ocekivano, nacrtano)') && bundle.includes('INSUNITS[doc.jedinice] || INSUNITS.mm'));
  // strana sa koracima: postoji, nosi iste brojeve kao vezba i isti redosled kao test iznad
  const v = RV.nadjiRavnu('V20');
  assert.ok(fs.existsSync(path.join(root, 'studio', v.uputstvo)), v.uputstvo);
  const k = procitaj('studio/' + v.uputstvo);
  assert.match(k, /<html lang="sr-Latn">/); assert.match(k, /<meta name="viewport" content="width=device-width, initial-scale=1/);
  for (const t of ['?vezba=V20', '<code>0,0</code>', '<code>800</code>', '<code>500</code>', '<code>30,30</code>', '<code>740</code>', '<code>440</code>', '<code>350,0</code>', '<code>440,0</code>',
    '<code>350,30</code>', '<code>440,30</code>', '<code>350,120</code>', '<code>325,470</code>', '<code>475,470</code>', '<code>325,485</code>', '<code>150</code>', '<code>90</code>', '100 / 100'])
    assert.ok(k.includes(t), 'koraci: ' + t);
  const red = ['0,0', '30,30', '350,0', '440,0', 'Trim', '350,30', 'Luk', '325,470', '475,470', '325,485', 'Proveri'].map((t) => k.indexOf(t, k.indexOf('<ol class="koraci">')));
  assert.ok(red.every((i) => i > 0), JSON.stringify(red));
  assert.deepEqual([...red].sort((a, b) => a - b), red, 'redosled koraka kao u proveri');
  assert.doesNotMatch(k.replace(/<style>[\s\S]*?<\/style>/, ''), /(?<!\p{L})(mjer|uvijek|prije|gdje|lijev)/iu);
  // lekcije i uputstvo vode na vezbu; uputstvo vise ne tvrdi da je sve u milimetrima
  const lek = procitaj('studio/lekcije.html'), u = procitaj('studio/uputstvo.html');
  assert.ok(lek.includes('href="./?vezba=V20"'), 'lekcije vode na V20');
  assert.ok(u.includes('?vezba=V20') && u.includes('uputstva/Vezba_20_vikendica.html'));
  assert.ok(!u.includes('Sve mere su u milimetrima.'), 'platno nije uvek u mm');
  assert.ok(u.includes('Crtanje osnove u centimetrima vežbaš u Studiju: <a href="./?vezba=V20">V20 · Vikendica</a>'));
});

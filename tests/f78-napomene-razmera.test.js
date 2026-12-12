'use strict';
// F78 (Semir, 12.12.2026, izbor A posle pitanja studenta u Zadatku 1): tekst i kote po razmeri u crtezima u cm.
//  - TEXT u crtezu u cm (V20, V21, slobodan u cm): ponudjene visine 25, 35, 50, 70 (2,5 do 7 mm na listu 1:100),
//    upit kaze koliko je to na listu; klik na upitu visine i dalje zadaje visinu rastojanjem (kao AutoCAD), ali uz poruku
//  - kota nosi razmeru (kota.razmera = 10, kao DIMSCALE): tekst i strelice 25 jedinica; crtez u mm ostaje isti
//  - DIM pokrece linearnu kotu (DIM je na AutoCAD traci Annotation; student ga s pravom kuca)
//  - DXF: blok kote, HEADER i dopuna stila nose uvecane velicine istim kodovima kao do sada
// Platno (broj kote se vidi) i prelazak starih kota pri ucitavanju proverava sonda u pregledacu (sesija F78).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const KOTA = require('../core/kota');
const DXF = require('../core/dxf');
const KOM = require('../studio/komande');
const ST = require('../studio/stampa');
const C = require('../predaja/cadpack');
const RV = require('../katalog/vezbe-ravne');
const SLB = require('../katalog/slobodno');

const koren = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(koren, rel), 'utf8').replace(/\r\n/g, '\n');
const blizu = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const V21 = SLB.nadjiSlobodan('V21'), V20 = RV.nadjiRavnu('V20'), SL_MM = SLB.nadjiSlobodan('SLOBODNO'), SL_CM = SLB.nadjiSlobodan('SLOBODNO-CM');

function studio(v) {
  const S = { ent: [], undo: [], nextId: 1000, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: { x: 0, y: 0 }, ortho: false, kom: null, izbor: [], v };
  const poruke = [];
  const M = KOM.motor(S, { zapisi: () => {}, poruka: (t) => poruke.push(t), sacuvaj: () => {}, zum: () => {}, tolerancija: () => 1 });
  const radi = (...koraci) => { for (const k of koraci) { if (Array.isArray(k)) M.tacka({ x: k[0], y: k[1] }); else M.predaj(k); } };
  return { S, M, radi, poruke };
}
const kote = (S) => S.ent.filter((e) => e.type === 'DIMENSION');
const tekstovi = (S) => S.ent.filter((e) => e.type === 'TEXT');

test('f78 razmera napomena: 10 u crtezima u cm (V20, V21, slobodan u cm), 1 u crtezima u mm i bez vezbe', () => {
  assert.ok(V21 && V20 && SL_MM && SL_CM);
  assert.deepEqual([V21, V20, SL_CM].map((v) => KOM.razmeraNapomena({ v })), [10, 10, 10]);
  assert.deepEqual([{ v: SL_MM }, { v: { jedinica: 'mm' } }, {}, null].map(KOM.razmeraNapomena), [1, 1, 1, 1]);
});

test('f78 TEXT u V21: ponudjene visine 25, 35, 50, 70, upit kaze visinu na listu 1:100, Enter daje 25', () => {
  const { S, M, radi, poruke } = studio(V21);
  radi('DT', [300, 300]);
  assert.deepEqual(M.upit(), ['Visina <25> (2,5 mm na listu 1:100)', [['↵ 25', ''], ['35', '35'], ['50', '50'], ['70', '70']]]);
  radi('0');
  assert.equal(poruke.at(-1), 'Visina mora biti pozitivan broj (npr. 25).');
  radi('', '', 'Dnevna soba', '');
  const [t] = tekstovi(S);
  assert.equal(t.height, 25);
  assert.ok(blizu(t.height * ST.mmNaPapiru('cm', 100), 2.5), '25 jedinica u cm je 2,5 mm na listu 1:100');
  radi('DT', [0, 0], '35', '', 'VARIJANTA 1', '');
  assert.equal(tekstovi(S)[1].height, 35);
  radi('DT', [0, -100]);
  assert.deepEqual(M.upit(), ['Visina <35> (3,5 mm na listu 1:100)', [['↵ 35', ''], ['25', '25'], ['50', '50'], ['70', '70']]]);
});

test('f78 TEXT: klik na upitu visine zadaje visinu rastojanjem, ali student dobija poruku sa visinom i ispravnim brojem', () => {
  const { S, M, radi, poruke } = studio(V21);
  radi('DT', [300, 300], [500, 300]);
  assert.equal(S.kom.visina, 200);
  assert.equal(poruke.at(-1), 'Visina teksta je 200 (20 mm na listu 1:100): klik je zadao rastojanje od početne tačke. Za tačnu visinu otkucaj broj, npr. 25 (Esc, pa DT ponovo).');
  assert.equal(M.upit()[0], 'Ugao teksta <0>', 'komanda ide dalje kao u AutoCAD-u');
  radi('', 'Dnevna soba', '');
  radi('DT', [300, 100]);
  // zapamcena visina ostaje (kao TEXTSIZE), ali upit pokazuje koliko je to na listu i nudi ispravne visine
  assert.deepEqual(M.upit(), ['Visina <200> (20 mm na listu 1:100)', [['↵ 200', ''], ['25', '25'], ['35', '35'], ['50', '50'], ['70', '70']]]);
  // crtez u mm: ista poruka bez dela o listu
  const mm = studio(SL_MM);
  mm.radi('DT', [0, 0], [0, 7]);
  assert.equal(mm.poruke.at(-1), 'Visina teksta je 7: klik je zadao rastojanje od početne tačke. Za tačnu visinu otkucaj broj, npr. 2.5 (Esc, pa DT ponovo).');
});

test('f78 TEXT u crtezu u mm ostaje isti; poslednja visina iz mm crteza ne prelazi u crtez u cm (ni obrnuto)', () => {
  const { S, M, radi } = studio(SL_MM);
  radi('DT', [10, 20]);
  assert.deepEqual(M.upit(), ['Visina <2.5>', [['↵ 2.5', ''], ['3.5', '3.5'], ['5', '5'], ['7', '7']]]);
  radi('5', '', 'A', '');
  radi('DT', [10, 0]);
  assert.equal(M.upit()[0], 'Visina <5>');
  radi('', '', 'B', '');
  S.v = V21;   // student prelazi na Zadatak 1 u istoj sesiji
  radi('DT', [300, 300]);
  assert.equal(M.upit()[0], 'Visina <25> (2,5 mm na listu 1:100)');
  radi('50', '', 'C', '');
  S.v = SL_MM;
  radi('DT', [0, 50]);
  assert.equal(M.upit()[0], 'Visina <2.5>');
});

test('f78 DIM pokrece linearnu kotu; DLI, DIMLIN i DIMLINEAR i dalje rade', () => {
  for (const ime of ['DIM', 'dim', '_dim', 'DLI', 'DIMLIN', 'DIMLINEAR']) assert.equal(KOM.komanda(ime), 'DIMLINEAR', ime);
  assert.equal(KOM.ALIJASI.DIM, 'DIMLINEAR');
  const { S, M, radi, poruke } = studio(V21);
  radi('dim');
  assert.equal(poruke.filter((p) => /Nepoznata/.test(p)).length, 0);
  assert.equal(S.kom.ime, 'DIMLINEAR');
  assert.match(M.upit()[0], /^Početak prve pomoćne linije/);
});

test('f78 kota u V21: razmera 10, tekst i strelice 25 jedinica (2,5 mm na listu 1:100), mera ista', () => {
  const { S, radi, poruke } = studio(V21);
  radi('L', [0, 0], [800, 0], '');
  radi('DIM', [0, 0], [800, 0], [400, -60]);
  const [k] = kote(S);
  assert.deepEqual(k.kota, { vrsta: 0, ugao: 0, d13: { x: 0, y: 0 }, d14: { x: 800, y: 0 }, razmera: 10 });
  assert.equal(poruke.at(-1), 'Kota = 800');
  assert.equal(KOTA.mera(k), 800);
  const c = KOTA.crtez(k), st = KOTA.stilKote(k);
  assert.deepEqual(st, { strelica: 25, tekst: 25, odmak: 6.25, preko: 12.5, razmak: 6.25 });
  assert.equal(c.tekst.visina, 25);
  assert.ok(blizu(c.tekst.visina * ST.mmNaPapiru('cm', 100), 2.5));
  assert.ok(blizu(c.tekst.p.y, -60 + 6.25), 'tekst je razmak iznad kotne linije');
  assert.ok(blizu(Math.abs(c.strelice[0][1].x - c.strelice[0][0].x), 25), 'duzina strelice');
  // pomocna linija pocinje odmak od tacke i prelazi kotnu liniju za prepust
  const pom = c.duzi[0];
  assert.ok(blizu(pom[0].y, -6.25) && blizu(pom[1].y, -60 - 12.5));
  // V20 (ocenjena vezba u cm) i slobodan crtez u cm isto
  for (const v of [V20, SL_CM]) {
    const s = studio(v);
    s.radi('DLI', [0, 0], [800, 0], [400, -60]);
    assert.equal(kote(s.S)[0].kota.razmera, 10, v.id);
  }
});

test('f78 kota u crtezu u mm je ista kao pre: bez polja razmera, stil ISO-25', () => {
  const { S, radi } = studio(SL_MM);
  radi('DLI', [0, 0], [80, 0], [40, -10]);
  const [k] = kote(S);
  assert.deepEqual(k.kota, { vrsta: 0, ugao: 0, d13: { x: 0, y: 0 }, d14: { x: 80, y: 0 } });
  assert.equal(KOTA.stilKote(k), KOTA.STIL);
  assert.equal(KOTA.crtez(k).tekst.visina, 2.5);
  // kota bez vezbe u stanju (testovi starijih faza, Mobi): razmera 1
  const bez = studio(undefined);
  bez.radi('DLI', [0, 0], [80, 0], [40, -10]);
  assert.equal('razmera' in kote(bez.S)[0].kota, false);
  // neispravna razmera se cita kao 1
  for (const r of [0, -3, NaN, '10', null]) assert.equal(KOTA.razmeraKote({ kota: { razmera: r } }), 1, String(r));
  assert.equal(KOTA.stilZa(1), KOTA.STIL);
});

test('f78 kota precnika i poluprecnika u cm: razmera 10, tekst 25, sredina teksta iznad linije; MOVE i MIRROR je cuvaju', () => {
  const { S, radi } = studio(V21);
  radi('C', [0, 0], '100');
  radi('DDI', [100, 0], [50, 0]);
  radi('DRA', [0, 100], [0, 50]);
  const [d, r] = kote(S);
  assert.equal(d.kota.razmera, 10); assert.equal(r.kota.razmera, 10);
  assert.equal(KOTA.tekstKote(d), 'Ø200'); assert.equal(KOTA.tekstKote(r), 'R100');
  const cd = KOTA.crtez(d);
  assert.equal(cd.tekst.visina, 25);
  assert.ok(blizu(cd.tekst.p.y, 6.25), 'tekst je razmak iznad kotne linije');
  assert.ok(blizu(d.p2.y, 6.25 + 12.5), 'sredina teksta (kod 11) je razmak + pola visine iznad linije');
  const pom = KOTA.preslikajKotu(d, (p) => ({ x: p.x + 1000, y: p.y }));
  assert.equal(pom.kota.razmera, 10);
  assert.ok(blizu(pom.p2.y, d.p2.y) && blizu(pom.p2.x, d.p2.x + 1000));
  const lin = KOTA.linearna({ x: 0, y: 0 }, { x: 800, y: 0 }, { x: 400, y: -60 }, undefined, 10);
  assert.equal(KOTA.preslikajKotu(lin, (p) => ({ x: -p.x, y: p.y })).kota.razmera, 10);
});

test('f78 DXF: blok kote, HEADER i dopuna stila nose uvecane velicine (25); crtez u mm pise 2.5 kao do sada', () => {
  const linije = (v) => {
    const { S, radi } = studio(v);
    const m = v === V21 ? 10 : 1;
    radi('L', [0, 0], [80 * m, 0], '');
    radi('DLI', [0, 0], [80 * m, 0], [40 * m, -6 * m]);
    return { S, L: DXF.entitiesToDxf({ entities: S.ent, jedinice: v.jedinica }).split(/\r?\n/).map((s) => s.trim()) };
  };
  const posle = (L, ime) => Number(L[L.indexOf(ime) + 2]);
  const dopuna = (L) => {
    const i = L.findIndex((s, j) => s === 'DIMENSION' && L[j - 1] === '0'), a = L.indexOf('DSTYLE', i), par = {};
    for (let j = a + 3; L[j] === '1070' && L[j + 2] !== '1002'; j += 4) par[L[j + 1]] = Number(L[j + 3]);
    return par;
  };
  // TEXT u bloku kote: parovi kod/vrednost od TEXT do sledeceg entiteta, kod 40 = visina
  const visinaTekstaBloka = (L) => {
    const t = L.findIndex((x, j) => x === 'TEXT' && L[j - 1] === '0' && j > L.indexOf('BLOCK'));
    for (let j = t + 1; j + 1 < L.length && L[j] !== '0'; j += 2) if (L[j] === '40') return Number(L[j + 1]);
    return null;
  };
  const cm = linije(V21), mm = linije(SL_MM);
  assert.deepEqual(['$DIMASZ', '$DIMTXT', '$DIMEXO', '$DIMEXE', '$DIMGAP'].map((v) => posle(cm.L, v)), [25, 25, 6.25, 12.5, 6.25]);
  assert.deepEqual(['$DIMASZ', '$DIMTXT', '$DIMEXO', '$DIMEXE', '$DIMGAP'].map((v) => posle(mm.L, v)), [2.5, 2.5, 0.625, 1.25, 0.625]);
  const dc = dopuna(cm.L), dm = dopuna(mm.L);
  assert.deepEqual([dc['41'], dc['42'], dc['44'], dc['140'], dc['147']], [25, 6.25, 12.5, 25, 6.25]);
  assert.deepEqual([dm['41'], dm['42'], dm['44'], dm['140'], dm['147']], [2.5, 0.625, 1.25, 2.5, 0.625]);
  assert.deepEqual([dc['278'], dc['271'], dc['78'], dc['77']], [44, 2, 8, 1], 'decimalni zarez i ostalo kao do sada');
  assert.equal('40' in dc, false, 'DIMSCALE se ne pise: velicine su vec uvecane');
  assert.equal(visinaTekstaBloka(cm.L), 25);
  assert.equal(visinaTekstaBloka(mm.L), 2.5);
  assert.match(cm.L.join('\n'), /\$INSUNITS\n70\n5\n/);
  // citac i dalje vidi istu kotu i istu meru
  const kd = DXF.parseDxfDoc(cm.L.join('\n')).entities.filter(C.jeKota);
  assert.deepEqual(kd.map((k) => KOTA.mera(k)), [800]);
});

test('f78 predaja V21 sa kotom: paket je ispravan, crtez.json cuva razmeru kote, crtez.dxf ima kotu', () => {
  const { S, radi } = studio(V21);
  radi('REC', [0, 0], [800, 500]);
  radi('DIM', [0, 0], [800, 0], [400, -60]);
  radi('DT', [300, 250], '', '', 'Dnevna soba', '');
  const p = C.sastavi({ indeks: '125/26', vezba: 'V21', ime: 'Ana', ent: S.ent, dnevnik: '', kreirano: '2026-12-12T00:00:00.000Z' });
  const r = C.proveri(p.tekst);
  assert.ok(r.ispravan, r.greske.join('; '));
  const delovi = JSON.parse(p.tekst).delovi;
  const kj = JSON.parse(delovi['crtez.json']).entiteti.filter(C.jeKota);
  assert.equal(kj.length, 1);
  assert.equal(kj[0].kota.razmera, 10);
  assert.equal(DXF.parseDxfDoc(delovi['crtez.dxf']).entities.filter(C.jeKota).length, 1);
  // crtez.dxf iz paketa i Preuzmi DXF (isti izvor, dxfCrteza) nose uvecanu kotu: razmera ne sme da ispadne na putu do DXF-a
  // (AutoCAD proba 12.12.2026 je to uhvatila: uDxf je prepisivao kotu bez razmere, pa je DXF nosio 2,5)
  const dxfovi = [delovi['crtez.dxf'], C.dxfCrteza({ ent: S.ent, indeks: '125/26', vezba: 'V21', ime: 'Ana', jedinice: 'cm', razmeraZaglavlja: 10 })];
  assert.equal(dxfovi[0], dxfovi[1]);
  const L = dxfovi[0].split(/\r?\n/).map((s) => s.trim());
  assert.deepEqual(['$DIMTXT', '$DIMASZ'].map((v) => Number(L[L.indexOf(v) + 2])), [25, 25]);
  const d = L.findIndex((x, j) => x === 'DIMENSION' && L[j - 1] === '0'), a = L.indexOf('DSTYLE', d), par = {};
  for (let j = a + 3; L[j] === '1070' && L[j + 2] !== '1002'; j += 4) par[L[j + 1]] = Number(L[j + 3]);
  assert.deepEqual([par['41'], par['140']], [25, 25]);
});

test('f78 Štampa: kota u V21 na listu 1:100 ima tekst 2,5 mm i ulazi u obuhvat sa uvecanim strelicama', () => {
  const { S, radi } = studio(V21);
  radi('REC', [0, 0], [800, 500]);
  radi('DIM', [0, 0], [800, 0], [400, -60]);
  const l = ST.list({ ent: S.ent.filter(ST.zaStampu), zaglavlje: false, jedinica: 'cm', n: 100, orijentacija: 'polozeno', format: 'A3', oznaka: 'V21' });
  assert.match(l.svg, /font-size="2\.5"[^>]*>800</);
  const ob = ST.obuhvat(S.ent.filter(ST.zaStampu));
  assert.ok(blizu(ob.visina, 500 + 60 + 12.5), 'pomocna linija prelazi kotnu za 12,5');
});

test('f78 Studio u pregledacu: stare kote u crtezu u cm dobijaju razmeru pri ucitavanju, a potvrda ranije predaje i dalje vazi', () => {
  const app = procitaj('studio/app.js');
  assert.match(app, /const rn = K\.razmeraNapomena\(S\);\n\s*if \(rn > 1\) for \(const e of S\.ent\) if \(e && e\.type === 'DIMENSION' && e\.kota && e\.kota\.razmera == null\) e\.kota\.razmera = rn;/);
  assert.match(app, /p === potpisCrteza\(\) \|\| p === potpisCrtezaStari\(\) \|\| p === potpisCrtezaBezRazmereKota\(\)/);
  // polje razmera je poslednje u objektu kota: zapis bez njega je isti kao zapis kote nacrtane pre F78
  const stara = { vrsta: 0, ugao: 0, d13: { x: 0, y: 0 }, d14: { x: 800, y: 0 } };
  const presla = { ...stara }; presla.razmera = 10;
  const { razmera, ...bez } = presla;
  assert.equal(razmera, 10);
  assert.equal(JSON.stringify(bez), JSON.stringify(stara));
});

test('f78 jezik: dopunjeni upit visine ima engleski prevod (SR+EN i EN), upit u mm ostaje isti', () => {
  const J = require('../studio/jezik');
  const opc = [['↵ 25', ''], ['35', '35']];
  const sren = J.upit('sren', 'TEXT', 'Visina <25> (2,5 mm na listu 1:100)', opc);
  assert.equal(sren.glavni, 'TEXT Specify height <25> (2.5 mm on the sheet at 1:100):');
  assert.equal(sren.sporedni, 'Visina <25> (2,5 mm na listu 1:100)');
  assert.equal(J.upit('en', 'TEXT', 'Visina <200> (20 mm na listu 1:100)', opc).glavni, 'TEXT Specify height <200> (20 mm on the sheet at 1:100):');
  assert.equal(J.upit('sr', 'TEXT', 'Visina <25> (2,5 mm na listu 1:100)', opc).glavni, 'TEXT · Visina <25> (2,5 mm na listu 1:100):');
  assert.equal(J.upit('en', 'TEXT', 'Visina <2.5>', opc).glavni, 'TEXT Specify height <2.5>:');
});

test('f78 uputstvo: visine teksta za crtez u cm, DIM uz DLI', () => {
  const u = procitaj('studio/uputstvo.html');
  assert.match(u, /U crtežu u cm \(vikendica\) ponuđene su 25, 35, 50 i 70/);
  assert.match(u, /<code>DLI<\/code> ili <code>DIM<\/code>/);
  assert.match(u, /Ne klikći na upitu visine/);
});

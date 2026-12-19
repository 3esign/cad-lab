'use strict';
// F93 (nalog 18.12.2026): Otvori .cadpack u Studiju. Student koji je izgubio crtez u pregledacu (drugi racunar,
// obrisano skladiste) vraca ga iz svog paketa, pa u Zadatku 2 radi „Iz Zadatka 1“ i Ctrl+C / Ctrl+V. Merilo: crtez
// otvoren iz paketa i ponovo spakovan daje isti DXF (isti objekti, ista popuna, iste linije uzorka) i prolazi proveru.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const OP = require('../studio/otvori-paket');
const PK = require('../predaja/cadpack');
const DXF = require('../core/dxf');
const SR = require('../core/srafura');
const { MODULI } = require('../tools/build-studio');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const T = (x, y) => ({ x, y });
let id = 0;
const L = (a, b, layer = 'VIDLJIVE') => ({ id: 'S' + (++id), type: 'LINE', p1: a, p2: b, layer, pogled: 'nacrt' });
const pravougaonik = (x0, y0, x1, y1) => [L(T(x0, y0), T(x1, y0)), L(T(x1, y0), T(x1, y1)), L(T(x1, y1), T(x0, y1)), L(T(x0, y1), T(x0, y0))];
function srafura(ent, tacka, obrazac, skala = 10, ugaoSt = 0) {
  const g = SR.granicaOdTacke(ent.filter((e) => e.type !== 'HATCH' && e.type !== 'TEXT' && e.type !== 'DIMENSION'), tacka);
  assert.ok(!g.greska, g.greska);
  const petlje = g.petlje.map((pe) => pe.map((z) => ({ x: +z.x.toFixed(6), y: +z.y.toFixed(6) })));
  return { id: 'S' + (++id), type: 'HATCH', obrazac, skala, ugao: +((ugaoSt * Math.PI) / 180).toFixed(12), petlje, layer: 'SRAFURA', pogled: 'nacrt', povrsina: +SR.povrsina(petlje).toFixed(6) };
}
const paket = (ent, ime = 'Ana Test') => PK.sastaviBezOcene({ indeks: '91/26', vezba: 'V21', ime, ent, dnevnik: '{"ev":"linija"}\n', kreirano: '2026-12-14T21:25:00.000Z' });

/** Sta crtez.dxf nosi: broj objekata po tipu (bez srafure), povrsina pune popune i ukupna duzina linija uzorka. */
function otisakDxf(tekst) {
  const d = DXF.parseDxfDoc(tekst).entities, b = {};
  for (const e of d) if (e.layer !== 'SRAFURA') b[e.type] = (b[e.type] || 0) + 1;
  const solidi = d.filter((e) => e.type === 'SOLID' && e.layer === 'SRAFURA');
  const A = solidi.reduce((s, e) => { const q = [e.p1, e.p2, e.p4, e.p3]; let a = 0; for (let i = 0; i < 4; i++) a += q[i].x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * q[i].y; return s + Math.abs(a / 2); }, 0);
  const uzorak = d.filter((e) => e.type === 'LINE' && e.layer === 'SRAFURA');
  const duz = uzorak.reduce((s, e) => s + Math.hypot(e.p2.x - e.p1.x, e.p2.y - e.p1.y), 0);
  return { b, A: +A.toFixed(3), linijaUzorka: uzorak.length, duz: +duz.toFixed(3) };
}
const ponovo = (r) => PK.sastaviBezOcene({ indeks: r.indeks, vezba: r.vezba, ime: r.ime, ent: r.ent.map((e, i) => ({ ...e, id: 'S' + (i + 1) })) });

function osnova() {
  id = 0;
  const zid = [...pravougaonik(0, 0, 1000, 600), ...pravougaonik(25, 25, 975, 575)];   // zid sa unutrasnjom konturom
  const soba = [...pravougaonik(100, 100, 400, 300), ...pravougaonik(500, 100, 800, 400)];
  const stub = pravougaonik(600, 200, 650, 250);   // ostrvo u sobi 2
  const ent = [...zid, ...soba, ...stub,
    { id: 'S' + (++id), type: 'CIRCLE', center: T(900, 500), r: 30, layer: 'VIDLJIVE', pogled: 'nacrt' },
    { id: 'S' + (++id), type: 'ARC', center: T(450, 450), r: 50, startAngle: 0, endAngle: Math.PI / 2, layer: 'VIDLJIVE', pogled: 'nacrt' },
    { id: 'S' + (++id), type: 'DIMENSION', p1: T(500, -100), text: '', kota: { vrsta: 0, ugao: 0, d13: T(0, 0), d14: T(1000, 0), razmera: 10 }, layer: 'KOTE', pogled: 'nacrt' },
    { id: 'S' + (++id), type: 'TEXT', p1: T(150, 200), height: 25, rotation: 0, text: 'Dnevna soba · Ø 30', layer: 'TEKST', pogled: 'nacrt' }];
  ent.push(srafura(ent, T(10, 300), 'SOLID'));            // zid: puna popuna sa ostrvom (unutrasnjost)
  ent.push(srafura(ent, T(200, 200), 'ANSI31', 10));       // soba 1: kose linije
  ent.push(srafura(ent, T(520, 120), 'ANSI37', 5, 30));    // soba 2 sa stubom: mreza pod uglom
  return ent;
}

test('F93: paket V21 -> Studio -> paket daje isti crtez.dxf (linije, luk, krug, kota, tekst, puna popuna, uzorci) i prolazi proveru', () => {
  const ent = osnova(), p = paket(ent);
  assert.ok(PK.proveri(p.tekst).ispravan);
  const r = OP.crtezIzPaketa(p.tekst);
  assert.ok(!r.greska, r.greska);
  assert.equal(r.indeks, '91/26'); assert.equal(r.vezba, 'V21'); assert.equal(r.ime, 'Ana Test');
  assert.equal(r.ispravan, true);
  assert.deepEqual({ ...r.broj }, { linija: 20, krugova: 1, lukova: 1, kota: 1, tekstova: 1, srafura: 3, linijaSrafure: 0, preskoceno: 0, srafuraTrake: 0 });
  const h = r.ent.filter((e) => e.type === 'HATCH');
  assert.deepEqual(h.map((x) => x.obrazac).sort(), ['ANSI31', 'ANSI37', 'SOLID']);
  const a37 = h.find((x) => x.obrazac === 'ANSI37'), a31 = h.find((x) => x.obrazac === 'ANSI31');
  assert.equal(a37.skala, 5); assert.ok(Math.abs((a37.ugao * 180) / Math.PI - 30) < 1e-9 || Math.abs((a37.ugao * 180) / Math.PI - 120) < 1e-9);
  assert.equal(a37.petlje.length, 2, 'stub ostaje ostrvo');
  assert.equal(a31.skala, 10);
  const pun = h.find((x) => x.obrazac === 'SOLID');
  assert.ok(Math.abs(pun.povrsina - (1000 * 600 - 950 * 550)) < 1e-6, 'zid: spoljna minus unutrasnja kontura');
  const t = r.ent.find((e) => e.type === 'TEXT');
  assert.equal(t.text, 'Dnevna soba · Ø 30');
  assert.ok(r.ent.every((e) => !e.id && e.pogled === 'nacrt'), 'oznake daje Studio pri otvaranju');
  assert.match(r.dnevnik, /"ev":"linija"/);
  const nov = ponovo(r);
  assert.deepEqual(otisakDxf(nov.paket.delovi['crtez.dxf']), otisakDxf(p.paket.delovi['crtez.dxf']));
  assert.equal(JSON.parse(nov.paket.delovi['crtez.json']).entiteti.length, JSON.parse(p.paket.delovi['crtez.json']).entiteti.length, 'linije uzorka ne ulaze u crtez.json');
  assert.ok(PK.proveri(nov.tekst).ispravan, 'ponovna predaja prolazi proveru servera');
});

test('F93: srafura uzorka ciji je zid posle pomeren dobija trake: iste linije, bez povrsine; posle MOVE i dalje po jedna linija u traci', () => {
  id = 0;
  const zid = pravougaonik(0, 0, 400, 300);
  const h = srafura(zid, T(200, 150), 'ANSI31', 10);
  const ent = [zid[0], zid[1], zid[2], L(T(0, 300), T(0, 120)), h];   // leva ivica skracena: oblast vise nije zatvorena
  const p = paket(ent), r = OP.crtezIzPaketa(p.tekst);
  assert.equal(r.broj.srafuraTrake, 1); assert.equal(r.broj.linijaSrafure, 0);
  const tr = r.ent.find((e) => e.type === 'HATCH');
  assert.equal(tr.povrsina, 0); assert.equal(tr.trake, true);
  const nov = ponovo(r);
  assert.deepEqual(otisakDxf(nov.paket.delovi['crtez.dxf']), otisakDxf(p.paket.delovi['crtez.dxf']));
  assert.ok(PK.proveri(nov.tekst).ispravan);
  const pomeren = SR.preslikajSrafuru(tr, (z) => ({ x: z.x + 7.3, y: z.y + 11.9 }), 1, 0, 1);
  assert.equal(SR.linijeUzorka(pomeren).duzi.length, SR.linijeUzorka(tr).duzi.length, 'pomerena traka i dalje sece tacno jednu liniju');
});

test('F93: dve pune popune koje se dodiruju postaju jedna kontura; dvaput srafirana oblast jednom (bez ponistavanja)', () => {
  id = 0;
  const ent = [...pravougaonik(0, 0, 100, 100), ...pravougaonik(100, 0, 200, 100)];
  const a = srafura(ent, T(50, 50), 'SOLID'), b = srafura(ent, T(150, 50), 'SOLID'), dupla = srafura(ent, T(50, 50), 'SOLID');
  const r = OP.crtezIzPaketa(paket([...ent, a, b, dupla]).tekst);
  const h = r.ent.filter((e) => e.type === 'HATCH');
  assert.equal(h.length, 1); assert.equal(h[0].petlje.length, 1);
  assert.ok(Math.abs(h[0].povrsina - 20000) < 1e-6);
  assert.equal(h[0].petlje[0].length, 4, 'suvisna temena na zajednickoj ivici su izbacena');
});

test('F93: prilog iz svog CAD-a, tudji fajl i ostecen paket', () => {
  const pr = PK.sastaviBezOcene({ indeks: '91/26', vezba: 'V21', prilog: { ime: 'osnova.pdf', bajtovi: Buffer.from('%PDF-1.4\n%%EOF\n') } });
  assert.match(OP.crtezIzPaketa(pr.tekst).greska || '', /iz tvog CAD programa/);
  assert.match(OP.crtezIzPaketa('nije json').greska, /nije \.cadpack/);
  assert.match(OP.crtezIzPaketa('{"a":1}').greska, /nije \.cadpack/);
  assert.match(OP.crtezIzPaketa('').greska, /prazan/);
  // paket menjan posle preuzimanja: otvara se, ali se zna da ne prolazi proveru (Studio to upisuje u dnevnik)
  id = 0;
  const p = JSON.parse(paket(pravougaonik(0, 0, 10, 10)).tekst);
  const c = JSON.parse(p.delovi['crtez.json']); c.entiteti[0].p2.x = 11; p.delovi['crtez.json'] = JSON.stringify(c);
  const r = OP.crtezIzPaketa(JSON.stringify(p));
  assert.equal(r.ispravan, false); assert.ok(r.greskeProvere.length);
  assert.equal(r.ent.length, 4);
});

test('F93: Studio ima Otvori .cadpack u Predaji i „Vrati iz .cadpack“ u Zadatku 2; modul je u paketu Studija', () => {
  const html = procitaj('studio/index.html'), app = procitaj('studio/app.js');
  assert.match(html, /id="otvoriPaket"[^>]*>Otvori \.cadpack</);
  assert.match(html, /<input type="file" id="paketFajl" accept="\.cadpack,application\/json" hidden>/);
  assert.match(html, /id="podlogaPaket"[^>]*hidden[^>]*>Vrati iz \.cadpack/);
  assert.ok(MODULI.includes('studio/otvori-paket.js'));
  assert.ok(MODULI.indexOf('studio/otvori-paket.js') > MODULI.indexOf('predaja/cadpack.js'));
  assert.ok(procitaj('studio/cadlab.bundle.js').includes('defs["studio/otvori-paket.js"]'));
  // zamena postojeceg crteza samo posle potvrde, uz rezervu; isti zadatak se vraca sa U; trag u dnevniku
  assert.match(app, /confirm\(`U ovom pregledaču već postoji tvoj crtež/);
  assert.match(app, /upisi\(`\$\{KLJUC_REZERVE\}\.\$\{ki\}\.\$\{v\.id\}`/);
  assert.match(app, /M\.snimak\(true\);\s*\n\s*S\.ent = ent;/);
  assert.match(app, /'paket-otvoren'/);
  assert.match(app, /\$\('podlogaPaket'\)\.hidden = !!\(S\.podloga && S\.podloga\.length\)/);
});

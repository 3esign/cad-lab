'use strict';
// F91 (nalog 17.12.2026): Zadatak 2 (V22) sa crtezom iz Zadatka 1 (V21) kao podlogom za gledanje i kopiranje,
// brisanje slojeva kao u AutoCAD-u (Layer Properties · Svojstva lejera, LAYDEL), crtezi studenata ostaju pod istim
// kljucem, PLOT sa Fit to paper i Plot offset kao u AutoCAD-ovom dijalogu.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const K = require('../studio/komande');
const SLJ = require('../studio/slojevi');
const POD = require('../studio/podloga');
const ST = require('../studio/stampa');
const SLOB = require('../katalog/slobodno');
const { MODULI } = require('../tools/build-studio');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const T = (x, y) => ({ x, y });
const L = (id, a, b, layer = 'VIDLJIVE') => ({ id, type: 'LINE', p1: a, p2: b, layer, pogled: 'nacrt' });

function studio(dodatak) {
  const S = { ent: [], undo: [], nextId: 1, kom: null, sloj: 'VIDLJIVE', pogled: 'nacrt', ortho: false, kursor: T(0, 0), ...dodatak };
  const poruke = [], dnevnik = [];
  let slojeviPromenjeni = 0;
  const M = K.motor(S, { zapisi: (ev, p) => dnevnik.push([ev, p]), poruka: (t) => poruke.push(t), sacuvaj() {}, zum() {}, tolerancija: () => 1, slojeviPromenjeni: () => { slojeviPromenjeni++; } });
  const radi = (...xs) => xs.forEach((x) => (typeof x === 'string' ? M.predaj(x) : M.tacka(x)));
  return { S, M, radi, poruke, dnevnik, promene: () => slojeviPromenjeni };
}

/** Skladiste koje broji upise: podloga sme samo da cita. */
function skladiste(stavke) {
  const upisi = [];
  return { upisi, getItem: (k) => (k in stavke ? stavke[k] : null), setItem: (k) => upisi.push(k), removeItem: (k) => upisi.push('-' + k) };
}

// F92 (nalog 18.12.2026): list A3 u 1:100 je sada zadat (osnova, 2 preseka, 2 izgleda na jednom A3); rok i dalje nije.
test('F91: V22 je Zadatak 2 sa podlogom V21, ravan, u cm, bez roka; F92: list A3 u 1:100', () => {
  const v = SLOB.nadjiSlobodan('V22');
  assert.ok(v);
  assert.equal(v.podloga, 'V21');
  assert.equal(v.ravna, true); assert.equal(v.predaja, true); assert.equal(v.jedinica, 'cm');
  assert.equal(v.rok, undefined); assert.equal(v.list, 'A3'); assert.equal(v.razmeraLista, 100);
  assert.ok(MODULI.includes('studio/podloga.js'));
});

test('F91: podloga cita crtez V21 pod jednim od zapisa indeksa i nikad ne upisuje u skladiste', () => {
  const crtez = { ent: [L('S1', T(0, 0), T(800, 0)), L('S2', T(0, 0), T(0, 600), 'ZIDOVI'), null], nextId: 3, slojevi: { korisnicki: { ZIDOVI: { name: 'ZIDOVI', color: 1, linetype: 'CONTINUOUS', lineweight: 50 } }, stanje: {} } };
  const skl = skladiste({ [POD.kljucCrteza('125/26', 'V21')]: JSON.stringify(crtez), [POD.kljucCrteza('125/26', 'V22')]: 'ne ovaj' });
  const r = POD.citaj(skl, ['125-26', '125/26'], 'V21');
  assert.equal(r.kljuc, 'cadlab.crtez.125/26.V21');
  assert.equal(r.ent.length, 2);
  assert.equal(r.slojevi.korisnicki.ZIDOVI.color, 1);
  assert.deepEqual(skl.upisi, []);
  assert.equal(POD.citaj(skladiste({ 'cadlab.crtez.1/26.V21': '{pokvaren' }), ['1/26'], 'V21'), null);
  assert.equal(POD.citaj(skladiste({}), ['1/26'], 'V21'), null);
});

test('F91: kljuc sacuvanog crteza je isti kao do sada (cadlab.crtez.<indeks>.<vezba>), pa crtezi studenata prelaze na novu verziju', () => {
  const app = procitaj('studio/app.js');
  assert.ok(app.includes('const kljuc = (k) => `cadlab.${k}.${P.kljucIndeksa(S.indeks)}.${S.vezba}`;'));
  assert.equal(POD.kljucCrteza('91/26', 'V21'), 'cadlab.crtez.91/26.V21');
  assert.ok(!/setItem|removeItem/.test(procitaj('studio/podloga.js').replace(/\/\*[\s\S]*?\*\//g, '')));
});

test('F91: Z1 okvirom kopira iz Zadatka 1 na iste koordinate, pravi sopstveni sloj, podloga ostaje ista, jedan U vraca sve', () => {
  const podloga = [L('S1', T(0, 0), T(800, 0), 'ZIDOVI'), L('S2', T(0, 0), T(0, 600)), L('S3', T(2000, 0), T(2400, 0))];
  const pre = JSON.stringify(podloga);
  const { S, radi, promene } = studio({ v: { id: 'V22', podloga: 'V21' }, podloga, podlogaSlojevi: { korisnicki: { ZIDOVI: { name: 'ZIDOVI', color: 1, linetype: 'DASHED', lineweight: 50 } }, stanje: {} } });
  S.ent.push(L('S1', T(5, 5), T(6, 6)));
  S.nextId = 2;
  radi('Z1', T(-10, -10), T(900, 700));   // nadesno: Window, samo celi objekti
  assert.equal(S.ent.length, 3);
  const kopije = S.ent.slice(1);
  assert.deepEqual(kopije.map((e) => [e.p1, e.p2]), [[T(0, 0), T(800, 0)], [T(0, 0), T(0, 600)]]);
  assert.ok(kopije.every((e) => e.pogled === 'nacrt'));   // oznake su nove oznake ovog crteza (S2, S3), ne preuzete
  assert.equal(new Set(S.ent.map((e) => e.id)).size, 3);
  assert.deepEqual(S.izbor, kopije.map((e) => e.id));
  assert.equal(SLJ.sloj(S, 'ZIDOVI').linetype, 'DASHED');
  assert.ok(promene() >= 1);
  assert.equal(JSON.stringify(podloga), pre);
  radi('U');
  assert.equal(S.ent.length, 1);
  assert.equal(S.slojevi.korisnicki.ZIDOVI, undefined);
});

test('F91: Z1 pa Enter kopira ceo crtez; van Zadatka 2 i bez crteza iz Zadatka 1 nista ne kopira', () => {
  const a = studio({ v: { id: 'V22', podloga: 'V21' }, podloga: [L('S1', T(0, 0), T(1, 0)), L('S2', T(0, 0), T(0, 1))], podlogaSlojevi: null });
  a.radi('Z1', '');
  assert.equal(a.S.ent.length, 2);
  const b = studio({ v: { id: 'V20' } });
  b.radi('Z1', T(0, 0), T(1, 1));
  assert.equal(b.S.ent.length, 0);
  const c = studio({ v: { id: 'V22', podloga: 'V21' }, podloga: [] });
  c.radi('Z1', '');
  assert.equal(c.S.ent.length, 0);
});

test('F91: brisanje sloja kao u AutoCAD-u: ne brise sloj vezbe ni tekuci; zakljucan sa objektima ne; LAYDEL brise sloj i objekte, U vraca', () => {
  const { S, radi, M, poruke } = studio();
  SLJ.novi(S, 'POMOCNE', { color: 3 }); SLJ.novi(S, 'PRAZAN', {});
  S.ent.push(L('S1', T(0, 0), T(10, 0), 'POMOCNE'), L('S2', T(0, 5), T(10, 5)));
  S.nextId = 3;
  assert.equal(SLJ.proveriBrisanje(S, 'VIDLJIVE', S.ent).kod, 'ZASTICEN');
  S.sloj = 'POMOCNE';
  assert.equal(SLJ.proveriBrisanje(S, 'POMOCNE', S.ent, { saObjektima: true }).kod, 'TEKUCI');
  S.sloj = 'VIDLJIVE';
  assert.equal(SLJ.proveriBrisanje(S, 'POMOCNE', S.ent).kod, 'IMA_OBJEKATA');
  S.slojevi.stanje.POMOCNE = { lock: true };
  assert.equal(SLJ.proveriBrisanje(S, 'POMOCNE', S.ent, { saObjektima: true }).kod, 'ZAKLJUCAN');
  S.slojevi.stanje.POMOCNE = {};
  // prazan sloj: Delete u Layer Properties, bez potvrde
  assert.deepEqual(M.obrisiSloj('PRAZAN', true).ids, []);
  assert.equal(S.slojevi.korisnicki.PRAZAN, undefined);
  // LAYDEL: ime, pa potvrda Da
  radi('LAYDEL', 'pomocne');
  radi('D');
  assert.deepEqual(S.ent.map((e) => e.id), ['S2']);
  assert.equal(S.slojevi.korisnicki.POMOCNE, undefined);
  radi('U');
  assert.deepEqual(S.ent.map((e) => e.id).sort(), ['S1', 'S2']);
  assert.equal(S.slojevi.korisnicki.POMOCNE.color, 3);
  M.ponovi();
  assert.equal(S.slojevi.korisnicki.POMOCNE, undefined);
  // Ne: nista se ne brise
  const b = studio(); SLJ.novi(b.S, 'X', {}); b.S.ent.push(L('S1', T(0, 0), T(1, 0), 'X'));
  b.radi('LAYDEL', 'X', 'N');
  assert.equal(b.S.ent.length, 1); assert.ok(b.S.slojevi.korisnicki.X);
});

test('F91: Layer Properties · Svojstva lejera: naslov, kolona Delete i potvrda za sloj sa objektima', () => {
  const html = procitaj('studio/index.html');
  assert.match(html, /<h2 id="slojeviNaslov">Layer Properties · Svojstva lejera/);
  assert.match(html, /<th>Delete · Obriši<\/th>/);
  assert.match(html, /id="slojeviPotvrda"[^>]*hidden/);
  assert.match(procitaj('studio/app.js'), /grupaPogleda\.hidden = !!v\.ravna;/);   // Zadatak 1 i 2: bez dugmadi pogleda
});

test('F91: PLOT Fit to paper: razmera popunjava polje za crtez (nije iz liste), crtez staje, natpis sa decimalnim zarezom', () => {
  const ob = { minx: 0, miny: 0, maxx: 1374, maxy: 800, sirina: 1374, visina: 800 };   // cm
  const n = ST.uklopi(ob, 'cm', 'polozeno', true, 'A3');
  assert.ok(n > 30 && n < 60, String(n));
  assert.ok(ST.staje(ob, 'cm', n, 'polozeno', true, 'A3'));
  assert.ok(!ST.staje(ob, 'cm', n * 0.98, 'polozeno', true, 'A3'));
  assert.equal(ST.tekstRazmere(137.42), '1:137,42');
  assert.equal(ST.tekstRazmere(100), '1:100');
  assert.equal(ST.uklopi(null, 'mm', 'uspravno', false, 'A4'), null);
  const l = ST.list({ ent: [L('a', T(0, 0), T(1374, 0)), L('b', T(0, 0), T(0, 800))], jedinica: 'cm', n, fit: true, orijentacija: 'polozeno', format: 'A3', zaglavlje: true });
  assert.ok(l.staje);
  assert.match(l.svg, new RegExp(ST.tekstRazmere(n).replace(/[.]/g, '\\.') + ' \\(Fit to paper\\)'));
});

test('F91: PLOT offset: bez Center the plot donji levi ugao crteza je X, Y mm od ugla polja; oblast stampe samo u pregledu', () => {
  const ent = [L('a', T(0, 0), T(100, 0)), L('b', T(0, 0), T(0, 50))];
  const q = ST.poljaCrteza('uspravno', false, 'A4')[0];
  const l = ST.list({ ent, jedinica: 'mm', n: 1, orijentacija: 'uspravno', format: 'A4', pomak: { x: 10, y: 20 } });
  assert.ok(l.svg.includes(`<path d="M${q.x0 + 10} ${q.y1 - 20} L${q.x0 + 110} ${q.y1 - 20}"/>`), l.svg.slice(0, 600));
  const c = ST.list({ ent, jedinica: 'mm', n: 1, orijentacija: 'uspravno', format: 'A4' });
  assert.equal(c.pomak, null);
  assert.ok(!c.svg.includes('oblast-stampe'));
  assert.ok(ST.list({ ent, jedinica: 'mm', n: 1, pregled: true }).svg.includes('class="oblast-stampe"'));
  const html = procitaj('studio/index.html');
  assert.match(html, /id="stampaFit"/); assert.match(html, /id="stampaCentar" checked/); assert.match(html, /id="stampaPomakX"/);
});

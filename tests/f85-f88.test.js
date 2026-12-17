'use strict';
// F85-F88 (ideja 3487e995, 16.12.2026): pravi AutoCAD interfejs, postepene komande, slojevi i tipovi linija,
// PLINE uz LINE, poravnata kota i stil kota, Ctrl+Z/Ctrl+Y, desni klik i trening kucanja komandi.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const K = require('../studio/komande');
const KOTA = require('../core/kota');
const MR = require('../studio/mere');
const SLJ = require('../studio/slojevi');
const DR = require('../studio/dril');
const J = require('../studio/jezik');
const KUR = require('../katalog/kurikulum');
const PK = require('../predaja/cadpack');
const DXF = require('../core/dxf');
const CMD = require('../core/commands');
const { MODULI } = require('../tools/build-studio');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const T = (x, y) => ({ x, y });

function studio() {
  const S = { ent: [], undo: [], nextId: 1, kom: null, sloj: 'VIDLJIVE', pogled: 'nacrt', ortho: false, kursor: T(0, 0) };
  const poruke = [], dnevnik = [];
  const M = K.motor(S, { zapisi: (ev, p) => dnevnik.push([ev, p]), poruka: (t) => poruke.push(t), sacuvaj() {}, zum() {}, tolerancija: () => 1 });
  const radi = (...xs) => xs.forEach((x) => (typeof x === 'string' ? M.predaj(x) : M.tacka(x)));
  return { S, M, radi, poruke, dnevnik };
}

test('F85: panel Zadatak — crtež zadatka iznad „O vežbi“ (sklopljeno), sledeći korak ostaje iznad crteža', () => {
  const html = procitaj('studio/index.html');
  assert.ok(html.indexOf('id="korakSada"') < html.indexOf('id="zadatakSvg"'));
  assert.ok(html.indexOf('id="zadatakSvg"') < html.indexOf('id="zadatakCilj"'));
  assert.ok(html.indexOf('id="zadatakCilj"') < html.indexOf('id="oVezbi"'));
  assert.ok(!/<details id="oVezbi"[^>]*\bopen\b/.test(html));
});

test('F85: U pa REDO (MREDO, Ctrl+Y) vraća potez; nova izmena briše ono što se može vratiti', () => {
  const { S, M, radi, poruke } = studio();
  radi('L', '0,0', '10,0', '20,0', '');
  assert.equal(S.ent.length, 2);
  radi('U'); assert.equal(S.ent.length, 1);
  radi('REDO'); assert.equal(S.ent.length, 2);
  radi('U', 'U'); assert.equal(S.ent.length, 0);
  M.ponovi(); assert.equal(S.ent.length, 1);
  radi('L', '0,5', '10,5', '');   // nova izmena
  M.ponovi(); assert.equal(poruke.at(-1), 'Nema šta da se vrati (REDO).');
  assert.equal(K.komanda('mredo'), 'REDO');
});

test('F85: Ctrl+Z i Ctrl+Y iz komandne linije i DYN polja; desni klik je Cancel ili ponovi alat; srednji taster i Shift pomeraju pogled', () => {
  const app = procitaj('studio/app.js');
  assert.match(app, /function precicaIstorije\(ev, polje\)/);
  assert.match(app, /unos\.addEventListener\('keydown', \(ev\) => \{\n    if \(precicaIstorije\(ev, unos\)\) return;/);
  assert.match(app, /if \(precicaIstorije\(ev, polje\)\) return;   \/\/ F85/);
  assert.match(app, /if \(precicaIstorije\(ev, null\)\) return;/);
  assert.match(app, /function desniKlik\(\) \{\n    if \(S\.kom\) \{[^\n]*prekiniKom\(\); return; \}/);
  assert.match(app, /pokreni\(S\.poslednjaKom\)/);
  assert.match(app, /if \(desni\) desniKlik\(\);/);
});

test('F86: DIMALIGNED (DAL) meri stvarnu dužinu kose ivice; tačka 10 je na kotnoj liniji paralelnoj ivici', () => {
  const { S, radi } = studio();
  radi('DAL', '0,0', '30,40', '-10,10');
  const k = S.ent[0];
  assert.equal(k.type, 'DIMENSION'); assert.equal(k.kota.vrsta, 1); assert.equal(k.layer, 'KOTE');
  assert.equal(KOTA.tekstKote(k), '50');
  assert.deepEqual(k.p1, { x: 18.8, y: 48.4 });
  // DXF: vrsta 70 = 1, bez ugla 50 (AutoCAD 2025 je istu kotu izmerio kao 50 posle -DIMSTYLE Apply, sesija c17975203101524lny)
  const dxf = PK.dxfCrteza({ ent: S.ent, indeks: '1/26', vezba: 'SLOBODNO', jedinice: 'mm' });
  assert.match(dxf, /\nDIMENSION\n8\nKOTE\n2\n\*D1\n10\n18\.8\n20\n48\.4\n[\s\S]*?\n70\n1\n13\n0\n23\n0\n/);
});

test('F86: rastojanje kotne linije od objekta u DYN polju (DLI i DAL): otkucano 10 = kotna linija 10 od ivice', () => {
  const { S, M, radi } = studio();
  radi('DLI', '0,0', '40,0');
  const o = M.mere();
  assert.equal(o.vrsta, 'odmak');
  assert.deepEqual(MR.polja(o).map((p) => p.natpis), ['Rastojanje kotne linije od objekta']);
  const p = MR.tacka(o, T(20, -3), { a: 10 });
  assert.deepEqual(p, { x: 20, y: -10 });
  M.tacka(p);
  assert.equal(S.ent[0].p1.y, -10);
  radi('DAL', '0,0', '30,40');
  const q = MR.tacka(M.mere(), T(-5, 5), { a: 10 });
  M.tacka(q);
  const k = S.ent[1], n = { x: -0.8, y: 0.6 };
  assert.ok(Math.abs((k.p1.x - 30) * n.x + (k.p1.y - 40) * n.y - 10) < 1e-6, 'kotna linija je 10 od kose ivice');
  assert.equal(MR.izKursora(M.mere() || o, T(20, -7)).a >= 0, true);
});

test('F86: DIMSTYLE (D) menja odmak, prepust, razmak, visinu teksta i strelicu; menja i nacrtane kote; ISO vraća ISO-25', () => {
  const { S, radi } = studio();
  radi('DLI', '0,0', '40,0', '20,-10');
  const pre = KOTA.crtez(S.ent[0]);
  radi('D', 'O', '2', 'V', '3.5', '');
  assert.deepEqual(S.dimstil, { odmak: 2, tekst: 3.5 });
  assert.deepEqual(S.ent[0].kota.stil, { odmak: 2, tekst: 3.5 });
  const posle = KOTA.crtez(S.ent[0]);
  assert.equal(posle.tekst.visina, 3.5);
  assert.ok(Math.abs(posle.duzi[0][0].y - -2) < 1e-9 && Math.abs(pre.duzi[0][0].y - -0.625) < 1e-9, 'pomoćna linija počinje 2 od objekta');
  radi('DLI', '0,10', '40,10', '20,20');
  assert.deepEqual(S.ent[1].kota.stil, { odmak: 2, tekst: 3.5 }, 'nova kota dobija stil');
  radi('U');
  assert.equal(S.ent.length, 1);
  radi('D', 'ISO', '');
  assert.equal(S.dimstil, null);
  assert.equal(S.ent[0].kota.stil, undefined, 'ISO-25 kota je opet bez polja stila (bajt-ista u DXF-u)');
  assert.deepEqual(KOTA.ociscenStil({ odmak: 0.625, tekst: -1, x: 3 }), {});
});

test('F87: PLINE (PL) — jedan objekat; U skida stranicu; Zatvori; Esc ostavlja nacrtano', () => {
  const { S, radi, M } = studio();
  radi('PL', '0,0', '100,0', '100,50', '0,50', 'U', '0,60', 'C');
  assert.equal(S.ent.length, 1);
  assert.deepEqual(S.ent[0], { id: 'S1', type: 'LWPOLYLINE', vertices: [T(0, 0), T(100, 0), T(100, 50), T(0, 60)], closed: true, layer: 'VIDLJIVE', pogled: 'nacrt' });
  radi('PL', '200,0', '@10,0', '@0,10');
  M.prekini();
  assert.equal(S.ent[1].vertices.length, 3);
  assert.equal(S.ent[1].closed, false);
});

test('F87: posle PLINE jedan U skida celu poliliniju, REDO je vraća; Poništi u komandi skida stranicu', () => {
  for (const kraj of ['C', '', null]) {
    const { S, radi, M } = studio();
    radi('L', '0,-20', '50,-20', '');
    radi('PL', '0,0', '50,0', '50,30', '0,30');
    if (kraj === null) M.prekini(); else radi(kraj);
    assert.equal(S.ent.length, 2, `PLINE završen sa ${JSON.stringify(kraj)}`);
    const pl = S.ent[1];
    radi('U');
    assert.deepEqual(S.ent.map((e) => e.type), ['LINE'], `jedan U skida celu poliliniju (${JSON.stringify(kraj)})`);
    radi('REDO');
    assert.deepEqual(S.ent[1], pl, 'REDO vraća istu poliliniju');
  }
  const { S, radi } = studio();
  radi('PL', '0,0', '50,0', 'U', 'U');
  assert.equal(S.ent.length, 0, 'Poništi do prve tačke: polilinije nema');
  assert.equal(S.undo.length, 0, 'i nema praznog koraka za U');
  radi('60,0', '60,30', '');
  assert.deepEqual(S.ent[0].vertices, [T(0, 0), T(60, 0), T(60, 30)]);
  radi('U');
  assert.equal(S.ent.length, 0);
});

test('F87: TRIM i OFFSET polilinije kao u AutoCAD-u; EXPLODE (X) je razlaže na linije', () => {
  const kv = { id: 'K', type: 'LWPOLYLINE', closed: true, vertices: [T(0, 0), T(100, 0), T(100, 50), T(0, 50)] };
  const r = CMD.trimAt([kv, { id: 'A', type: 'LINE', p1: T(30, -10), p2: T(30, 60) }, { id: 'B', type: 'LINE', p1: T(70, -10), p2: T(70, 60) }], T(50, 0));
  assert.deepEqual(r.replace[0].vertices, [T(70, 0), T(100, 0), T(100, 50), T(0, 50), T(0, 0), T(30, 0)]);
  assert.equal(r.replace[0].closed, false);
  assert.equal(CMD.trimAt([kv, { id: 'A', type: 'LINE', p1: T(30, -10), p2: T(30, 20) }], T(50, 0)).error, 'TRIM: zatvorena polilinija se odseca između dva preseka');
  const off = CMD.offsetPolilinija(kv, -5);
  assert.deepEqual(off.vertices.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })), [T(-5, -5), T(105, -5), T(105, 55), T(-5, 55)]);
  assert.equal(off.closed, true);
  const { S, M, radi } = studio();
  radi('PL', '0,0', '60,0', '60,30', '0,30', 'C', 'O', '5', T(30, 0.5), T(30, 10), '');
  assert.equal(S.ent.length, 2);
  assert.deepEqual(S.ent[1].vertices, [T(5, 5), T(55, 5), T(55, 25), T(5, 25)]);
  M.izborKlik(T(30, 0.3)); radi('X');
  assert.deepEqual(S.ent.map((e) => e.type), ['LWPOLYLINE', 'LINE', 'LINE', 'LINE', 'LINE']);
  assert.equal(S.ent[1].layer, 'VIDLJIVE');
});

test('F87: slojevi — sopstveni sloj (boja, tip linije), On/Off i Lock, zaštićeni slojevi vežbe; ocena po tipu linije', () => {
  const { S, radi, poruke } = studio();
  assert.equal(SLJ.novi(S, 'zid', { color: 5, linetype: 'HIDDEN' }).sloj.name, 'ZID');
  assert.match(SLJ.novi(S, 'Zid').greska, /već postoji/);
  assert.match(SLJ.novi(S, 'a/b').greska, /ne sme/);
  assert.match(SLJ.izmeni(S, 'NEVIDLJIVE', { linetype: 'CONTINUOUS' }).greska, /sloj vežbe/);
  S.sloj = 'ZID';
  radi('L', '0,0', '50,0', '');
  assert.equal(SLJ.zaOcenu(S, S.ent)[0].layer, 'NEVIDLJIVE', 'HIDDEN = nevidljiva ivica, kao DXF iz AutoCAD-a');
  SLJ.izmeni(S, 'ZID', { linetype: 'CENTER' });
  assert.equal(SLJ.zaOcenu(S, S.ent)[0].layer, 'OSE');
  SLJ.izmeni(S, 'ZID', { lock: true });
  radi('E', T(25, 0), '');
  assert.equal(S.ent.length, 1, 'zaključan sloj se ne bira');
  SLJ.izmeni(S, 'ZID', { lock: false, on: false });
  radi('E', T(25, 0), '');
  assert.equal(S.ent.length, 1, 'isključen sloj se ne bira');
  assert.match(SLJ.obrisi(S, 'ZID', S.ent).greska, /tekući/);
  S.sloj = 'VIDLJIVE';
  assert.match(SLJ.obrisi(S, 'ZID', S.ent).greska, /ima objekata: 1/);
  radi('LT', 'H');
  assert.match(poruke.at(-1), /VIDLJIVE je sloj vežbe/);
  assert.deepEqual(SLJ.procitaj({ korisnicki: { ZID: { color: 99, linetype: 'XX' }, VIDLJIVE: {} } }).korisnicki, { ZID: { name: 'ZID', color: 7, linetype: 'CONTINUOUS', lineweight: 25 } });
  assert.equal(K.komanda('la'), 'LAYER'); assert.equal(K.komanda('lt'), 'LINETYPE'); assert.equal(K.komanda('lts'), 'LTSCALE');
});

test('F87: LTSCALE i tipovi linija — crtice u merama crteza; DXF nosi HIDDEN, DASHED, sopstvene slojeve i $LTSCALE', () => {
  assert.deepEqual(SLJ.crticePx('HIDDEN', 1, 4), [12, 6]);
  assert.deepEqual(SLJ.crticePx('HIDDEN', 2, 4), [24, 12]);
  assert.deepEqual(SLJ.crticePx('HIDDEN', 1, 0.5), [], 'pregust obrazac je puna linija');
  assert.deepEqual(SLJ.crticePx('CONTINUOUS', 1, 4), []);
  for (const t of Object.keys(SLJ.TIPOVI)) assert.deepEqual([...SLJ.TIPOVI[t].obrazac], DXF.TIPOVI_LINIJA[t].obrazac, t);
  const { S, radi } = studio();
  radi('LTS', '2');
  assert.equal(S.ltscale, 2);
  assert.equal(SLJ.ltscale({ v: { razmeraZaglavlja: 10 } }, 10), 10, 'crtež u cm: podrazumevano 10');
  SLJ.novi(S, 'ZID', { color: 5, linetype: 'DASHED' });
  S.sloj = 'ZID';
  radi('PL', '0,0', '10,0', '10,10', '');
  const dxf = PK.dxfCrteza({ ent: SLJ.razlozi(S.ent), indeks: '1/26', vezba: 'SLOBODNO', jedinice: 'mm', slojevi: SLJ.zaDxf(S), ltscale: S.ltscale });
  assert.match(dxf, /\n9\n\$LTSCALE\n40\n2\n/);
  assert.match(dxf, /\nLTYPE\n2\nHIDDEN\n70\n0\n3\nHidden __ __ __ __\n72\n65\n73\n2\n40\n4\.5\n49\n3\n49\n-1\.5\n/);
  assert.match(dxf, /\nLAYER\n2\nZID\n70\n0\n62\n5\n6\nDASHED\n/);
  assert.match(dxf, /\nLAYER\n2\nNEVIDLJIVE\n70\n0\n62\n8\n6\nHIDDEN\n/);
  assert.equal((dxf.match(/\nLINE\n8\nZID\n/g) || []).length, 2, 'polilinija ide kao linije (R12 nema LWPOLYLINE)');
  assert.ok(!/LWPOLYLINE/.test(dxf));
});

test('F87/F88: nove komande su u kurikulumu, na traci (redosled iz acad.cuix) i u paketu studija', () => {
  for (const k of ['PLINE', 'REDO', 'LAYER', 'LINETYPE']) assert.equal(KUR.nedeljaKomande(k), 1, k);
  assert.equal(KUR.nedeljaKomande('EXPLODE'), 2); assert.equal(KUR.nedeljaKomande('LTSCALE'), 3);
  assert.equal(KUR.nedeljaKomande('DIMALIGNED'), 4); assert.equal(KUR.nedeljaKomande('DIMSTYLE'), 4);
  assert.deepEqual(KUR.nesklad(Object.keys(K.KOMANDE)), []);
  assert.deepEqual(J.PANELI.crtanje.alati.slice(0, 2), ['LINE', 'PLINE']);
  assert.deepEqual(J.PANELI.izmena.alati.slice(-3), ['ERASE', 'EXPLODE', 'OFFSET']);
  assert.deepEqual(J.PANELI.napomene.alati.slice(1, 3), ['DIMLINEAR', 'DIMALIGNED']);
  for (const m of ['studio/slojevi.js', 'studio/dril.js']) assert.ok(MODULI.includes(m), m);
  const b = procitaj('studio/cadlab.bundle.js');
  for (const m of ['studio/slojevi.js', 'studio/dril.js']) assert.ok(b.includes(`defs["${m}"]`), 'bundle: ' + m);
  const html = procitaj('studio/index.html');
  for (const id of ['slojeviDlg', 'slojeviTelo', 'noviSloj', 'ltscale', 'tekuciSloj', 'btnSlojevi', 'btnAlati', 'btnDril', 'trakaAlati', 'trakaDril', 'drilDlg', 'drilUnos']) assert.ok(html.includes(`id="${id}"`), id);
  // na racunaru zaglavlje ostaje jedan red (F74): Alati i Trening su u panelu Ucenje na traci, na telefonu u meniju
  assert.match(procitaj('studio/studio.css'), /\.traka > #btnAlati, \.traka > #btnDril \{ display: none; \}/);
});

test('F88: traka gore na računaru, Alati: učenje po nedeljama kurikuluma, kucanje svake komande ostaje slobodno', () => {
  const app = procitaj('studio/app.js'), css = procitaj('studio/studio.css');
  assert.match(app, /matchMedia\('\(min-width: 761px\) and \(min-height: 501px\)'\)/);
  assert.match(app, /document\.body\.insertBefore\(traka, radnoEl\); document\.body\.classList\.add\('traka-gore'\);/);
  assert.match(css, /body\.traka-gore \.donje \.prekidaci \{ order: 3;/);
  assert.match(css, /\.alati \[hidden\] \{ display: none !important; \}/);
  assert.match(app, /const uvedeno = KUR\.NEDELJE\.filter\(\(x\) => x\.n <= n\)\.flatMap\(\(x\) => x\.uvodi\);/);
  assert.match(app, /radi i sada/);
});

test('F88: trening komandi — radnja, alijas ili puno ime su tačni, pogrešna komanda se imenuje', () => {
  const q = DR.krug(['LINE', 'PLINE', 'RECTANG', 'OFFSET'], 10, () => 0, ['PLINE']);
  assert.equal(q.length, 10);
  assert.equal(q[0].ime, 'PLINE', 'nova komanda ove nedelje ide prva');
  const pl = q[0];
  assert.equal(pl.zapis, 'PL (PLINE)');
  assert.ok(DR.oceni(pl, 'pl').tacno && DR.oceni(pl, '_PLINE').tacno);
  assert.equal(DR.oceni(pl, 'L').poruka, '✗ L je L (LINE). Ovde se kuca: PL (PLINE)');
  assert.equal(DR.oceni(pl, 'qq').poruka, '✗ QQ nije komanda. Kuca se: PL (PLINE)');
  assert.equal(DR.zapis('REDO'), 'REDO');
  for (const k of Object.keys(K.KOMANDE)) assert.ok(DR.radnja(k), 'radnja za ' + k);
});

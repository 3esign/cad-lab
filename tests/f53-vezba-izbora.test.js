'use strict';
// F53 (08.12.2026): vezba izbora V18. Na platnu je gotova scena sa viskom; svaki zadatak se resava jednim okvirom,
// a samo jedan smer okvira (Window ili Crossing) bira tacno visak. Kvacica zadatka stize kad je visak obrisan
// jednim okvirom i kad je sve ostalo na crtezu; ocena (Proveri) poredi ono sto ostane sa ocekivanim crtezom.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const K = require('../studio/komande.js');
const G = require('../katalog/grader.js');
const KOR = require('../katalog/koraci.js');
const RV = require('../katalog/vezbe-ravne.js');
const PK = require('../predaja/cadpack.js');
const DOC = require('../core/doc.js');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const T = (x, y) => ({ x, y });
const v = RV.nadjiRavnu('V18');
const O = () => RV.ocekivanoRavne(v).pogledi;

/** Studio bez stranice: motor komandi nad pocetnom scenom, dnevnik ide u pracenje kao u studio/app.js. */
function studio() {
  const S = { ent: RV.pocetnaScena(v), undo: [], nextId: 1, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: T(0, 0), ortho: false, kom: null };
  const pracenje = KOR.novoPracenje(), dnevnik = [];
  const M = K.motor(S, { zapisi: (ev, d) => { dnevnik.push({ ev, ...d }); KOR.pratiBrisanja(pracenje, ev, d); }, poruka() {}, sacuvaj() {}, zum() {}, tolerancija: () => 2 });
  const ocena = () => G.oceni(O(), PK.predatoIzEntiteta(S.ent));
  const koraci = () => KOR.koraciVezbe(v, O(), ocena(), { ent: S.ent, pracenje });
  const zadatak = (i) => koraci()[i];
  return { S, M, pracenje, dnevnik, ocena, koraci, zadatak };
}
const zadaci = v.koraci.filter((k) => k.okvir);
const okvir = (M, a, b) => { M.izborKlik(a); M.izborKlik(b); };
// okviri iz koraka: zadatak 1 Window (sleva nadesno), zadatak 2 Crossing (zdesna nalevo)
const W1 = [T(10, -15), T(70, 65)], C2 = [T(195, 72), T(105, 68)];

test('f53: V18 je ravna vezba sa oznakom V + dve cifre, scena ima jedinstvene oznake, a visak i ono sto ostaje pokrivaju celu scenu', () => {
  assert.ok(/^V\d\d$/.test(v.id));
  assert.equal(RV.RAVNE.filter((x) => x.id === 'V18').length, 1);
  const ids = v.pocetak.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  const visak = zadaci.flatMap((k) => k.okvir.visak), ostaje = zadaci.flatMap((k) => k.okvir.ostaje);
  assert.deepEqual([...visak, ...ostaje].sort(), [...ids].sort(), 'svaki objekat scene je ili visak ili ostaje, tacno jednom');
  assert.deepEqual(RV.viskovi(v), visak);
  // ocekivani crtez je tacno scena bez viska: scena bez viska dobija 100, cela scena ne
  const bez = RV.pocetnaScena(v).filter((e) => !visak.includes(e.id));
  assert.equal(G.oceni(O(), PK.predatoIzEntiteta(bez)).poeni, 100);
  assert.ok(G.oceni(O(), PK.predatoIzEntiteta(RV.pocetnaScena(v))).poeni < 100);
  // pocetnaScena daje novu kopiju (izmena crteza ne menja podatke vezbe)
  const a = RV.pocetnaScena(v); a[0].p1.x = 999;
  assert.equal(RV.pocetnaScena(v)[0].p1.x, 0);
  assert.ok(RV.pocetnaScena(v).every((e) => e.pogled === 'nacrt' && e.layer));
});

/** Sve granice objekata scene (± pola mm) i nekoliko tacaka izmedju: okviri cije ivice padaju na te koordinate. */
function koordinate(osa) {
  const s = new Set([-30, 230, -40, 100]);
  for (const e of RV.pocetnaScena(v)) {
    const t = DOC.tackeObuhvata(e);
    for (const p of t) for (const d of [-0.5, 0.5]) s.add(p[osa] + d);
    if (e.type === 'CIRCLE') for (const d of [-0.7, 0, 0.7]) s.add(e.center[osa] + d * e.r);
  }
  return [...s].sort((a, b) => a - b);
}

test('f53: samo jedan smer okvira bira tacno visak zadatka (iscrpno po granicama objekata i 20000 slucajnih okvira)', () => {
  const ent = RV.pocetnaScena(v), xs = koordinate('x'), ys = koordinate('y');
  const okviri = [];
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) for (let k = 0; k < ys.length; k++) for (let l = k + 1; l < ys.length; l++) okviri.push([xs[i], ys[k], xs[j], ys[l]]);
  let seme = 53; const sl = () => { seme = (seme * 1103515245 + 12345) % 2147483648; return seme / 2147483648; };
  for (let n = 0; n < 20000; n++) { const x = [sl() * 240 - 30, sl() * 240 - 30].sort((a, b) => a - b), y = [sl() * 140 - 40, sl() * 140 - 40].sort((a, b) => a - b); okviri.push([x[0], y[0], x[1], y[1]]); }
  assert.ok(okviri.length > 100000, `okvira: ${okviri.length}`);
  const po = (ids) => ids.map((id) => ent.find((e) => e.id === id));
  const bira = (e, b, presecanje) => DOC.uProzoru(e, T(b[0], b[1]), T(b[2], b[3]), presecanje);
  // pravi smer: okvir iz koraka bira tacno visak (cela scena)
  for (const [z, b, presecanje] of [[zadaci[0], [...Object.values(W1[0]), ...Object.values(W1[1])], false], [zadaci[1], [...Object.values(C2[0]), ...Object.values(C2[1])], true]]) {
    assert.equal(z.okvir.smer, presecanje ? 'crossing' : 'window');
    const ids = ent.filter((e) => DOC.uProzoru(e, T(b[0], b[1]), T(b[2], b[3]), presecanje)).map((e) => e.id).sort();
    assert.deepEqual(ids, [...z.okvir.visak].sort(), z.naslov);
  }
  // drugi smer: nijedan okvir ne bira ceo visak bez ijednog objekta koji ostaje u toj ploci
  // (objekti druge ploce mogu samo da dodaju u izbor, pa je ovo dovoljno za "nijedan okvir ne bira tacno visak")
  for (const z of zadaci) {
    const presecanje = z.okvir.smer === 'window', visak = po(z.okvir.visak), ostaje = po(z.okvir.ostaje);
    let tacno = 0, ceoVisak = 0;
    for (const b of okviri) {
      if (!visak.every((e) => bira(e, b, presecanje))) continue;
      ceoVisak++;
      if (!ostaje.some((e) => bira(e, b, presecanje))) tacno++;
    }
    assert.ok(ceoVisak > 100, `${z.naslov}: drugi smer bira ceo visak u ${ceoVisak} okvira (provera nije prazna)`);
    assert.equal(tacno, 0, `${z.naslov}: ${presecanje ? 'Crossing' : 'Window'} ne sme nijednim okvirom izabrati tacno visak`);
  }
});

test('f53: oba zadatka pravim smerom (izbor bez komande, pa E i Delete): obe kvacice, ocena 100 / 100, bez upozorenja', () => {
  const st = studio();
  assert.deepEqual([st.zadatak(0).gotovo, st.zadatak(1).gotovo], [false, false]);
  assert.equal(st.zadatak(0).upozorenje, undefined);
  okvir(st.M, ...W1);
  assert.deepEqual([...st.S.izbor].sort(), ['Z6', 'Z7', 'Z8']);
  st.M.predaj('E');
  assert.equal(st.zadatak(0).gotovo, true);
  assert.equal(st.zadatak(1).gotovo, false);
  okvir(st.M, ...C2);
  assert.deepEqual([...st.S.izbor].sort(), ['Z15', 'Z16', 'Z17']);
  st.M.pokreni('ERASE');   // taster Delete u studiju zove isto (studio/app.js)
  const r = st.ocena();
  assert.equal(r.poeni, 100);
  const kk = Object.fromEntries(st.koraci().map((k) => [k.id, k.gotovo]));
  assert.deepEqual(kk, { k1: true, k2: true, visak: true, proveri: true, predaja: null });
  assert.deepEqual(st.pracenje.brisanja.map((b) => b.okvir), ['window', 'crossing']);
  const pr = new Set(st.S.ent.map((e) => e.id));
  assert.deepEqual(zadaci.map((z) => KOR.stanjeOkvira(z.okvir, pr, st.pracenje).smer), ['window', 'crossing']);
});

test('f53: prvo komanda E, pa okvir (brise odmah): i to je jedan okvir', () => {
  const st = studio();
  st.M.predaj('E'); st.M.tacka(W1[0], 'mis'); st.M.tacka(W1[1], 'mis'); st.M.predaj('');
  st.M.predaj('E'); st.M.tacka(C2[0], 'mis'); st.M.tacka(C2[1], 'mis'); st.M.predaj('');
  assert.deepEqual([st.zadatak(0).gotovo, st.zadatak(1).gotovo], [true, true]);
  assert.equal(st.ocena().poeni, 100);
});

test('f53: pogresan smer uzima i ono sto ostaje: nema kvacice, upozorenje kaze zasto, U vraca i drugi smer resava', () => {
  const st = studio();
  okvir(st.M, W1[1], W1[0]);   // isti okvir zdesna nalevo: Crossing (sece i ivice ploce i srednju liniju)
  assert.deepEqual([...st.S.izbor].sort(), ['Z1', 'Z3', 'Z5', 'Z6', 'Z7', 'Z8']);
  st.M.predaj('E');
  assert.equal(st.zadatak(0).gotovo, false);
  assert.match(st.zadatak(0).upozorenje, /i ono što treba da ostane/);
  assert.ok(st.ocena().poeni < 100);
  st.M.predaj('U');
  assert.equal(st.S.ent.length, 17);
  assert.equal(st.zadatak(0).upozorenje, undefined, 'posle U nema obrisanog, pa ni upozorenja');
  okvir(st.M, ...W1); st.M.predaj('E');
  assert.equal(st.zadatak(0).gotovo, true);

  const z2 = studio();   // zadatak 2 okvirom sleva nadesno oko celih linija: Window uzima i otvore
  okvir(z2.M, T(120, -25), T(180, 85));
  assert.deepEqual([...z2.S.izbor].sort(), ['Z13', 'Z14', 'Z15', 'Z16', 'Z17']);
  z2.M.predaj('E');
  assert.equal(z2.zadatak(1).gotovo, false);
  assert.match(z2.zadatak(1).upozorenje, /i ono što treba da ostane/);
});

test('f53: visak obrisan klikovima ili sa dva okvira nije resen jednim okvirom (ocena je ipak 100, zadatak nije)', () => {
  const st = studio();
  st.M.predaj('E'); for (const p of [T(24, 37), T(44, 13), T(64, 37)]) st.M.tacka(p, 'mis'); st.M.predaj('');
  okvir(st.M, ...C2); st.M.predaj('E');
  assert.equal(st.ocena().poeni, 100, 'crtez je isti kao ocekivani');
  assert.equal(st.zadatak(0).gotovo, false);
  assert.match(st.zadatak(0).upozorenje, /ne jednim okvirom/);
  assert.equal(st.zadatak(1).gotovo, true);

  const dva = studio();   // dva okvira pa jedno brisanje
  okvir(dva.M, T(10, 30), T(30, 45)); okvir(dva.M, T(30, 5), T(70, 45));
  assert.deepEqual([...dva.S.izbor].sort(), ['Z6', 'Z7', 'Z8']);
  dva.M.predaj('E');
  assert.equal(dva.zadatak(0).gotovo, false);

  const klikPaOkvir = studio();   // klik na krug pa okvir za ostala dva
  klikPaOkvir.M.izborKlik(T(24, 37)); okvir(klikPaOkvir.M, T(30, 5), T(70, 45));
  klikPaOkvir.M.predaj('E');
  assert.equal(klikPaOkvir.zadatak(0).gotovo, false);

  const deo = studio();   // samo deo viska
  okvir(deo.M, T(30, 5), T(70, 45)); deo.M.predaj('E');
  assert.equal(deo.zadatak(0).gotovo, false);
  assert.match(deo.zadatak(0).upozorenje, /Obrisano je 2 od 3/);
});

test('f53: U posle ispravnog brisanja pa brisanje klikovima: kvacice nema (vazi poslednje brisanje viska)', () => {
  const st = studio();
  okvir(st.M, ...W1); st.M.predaj('E');
  assert.equal(st.zadatak(0).gotovo, true);
  st.M.predaj('U');
  assert.equal(st.zadatak(0).gotovo, false);
  st.M.predaj('E'); for (const p of [T(24, 37), T(44, 13), T(64, 37)]) st.M.tacka(p, 'mis'); st.M.predaj('');
  assert.equal(st.zadatak(0).gotovo, false);
});

test('f53: Esc posle pogresnog okvira, pa nov pravi okvir: izbor pocinje iz pocetka i to je jedan okvir', () => {
  const st = studio();
  okvir(st.M, W1[1], W1[0]);
  assert.equal(st.S.izbor.length, 6);
  st.M.prekini();   // Esc bez komande skida izbor
  okvir(st.M, ...W1); st.M.predaj('E');
  assert.equal(st.zadatak(0).gotovo, true);
});

test('f53: pratiBrisanja: komanda bez izabranog brise brojanje; brisanja su ogranicena na 60', () => {
  const p = KOR.novoPracenje();
  KOR.pratiBrisanja(p, 'prozor', { ids: ['A'], presecanje: true });
  KOR.pratiBrisanja(p, 'izbor', { ids: ['A'], ukupno: 1 });
  KOR.pratiBrisanja(p, 'komanda', { k: 'LINE' });
  KOR.pratiBrisanja(p, 'brisanje', { id: 'A' });
  assert.equal(p.brisanja[0].okvir, null);
  for (let i = 0; i < 70; i++) KOR.pratiBrisanja(p, 'brisanje', { id: 'X' + i });
  assert.equal(p.brisanja.length, 60);
  KOR.pratiBrisanja(p, 'prozor', { ids: ['B', 'C'], presecanje: false });
  KOR.pratiBrisanja(p, 'brisanje', { ids: ['C', 'B'] });
  assert.equal(p.brisanja.at(-1).okvir, 'window');
});

test('f53: koraci V00 i V20 nemaju upozorenja ni kvacice okvira; slika zadatka V18 crta visak crveno, V00 bez crvenog', () => {
  for (const id of ['V00', 'V20']) {
    const w = RV.nadjiRavnu(id), oc = RV.ocekivanoRavne(w).pogledi;
    const kk = KOR.koraciVezbe(w, oc, G.oceni(oc, PK.predatoIzEntiteta([])), { ent: [], pracenje: KOR.novoPracenje() });
    assert.ok(kk.every((k) => !('upozorenje' in k)), id);
    assert.ok(!w.pocetak);
  }
  const svg = RV.svgRavne(v);
  assert.match(svg, /stroke="#d64541"/);
  assert.equal((svg.match(/<g fill="none" stroke="#d64541"[^>]*>(.*?)<\/g>/)[1].match(/<(line|circle) /g) || []).length, 6);
  assert.equal((svg.match(/stroke-dasharray/g) || []).length, 3, 'tri pomocne linije su crta-tacka');
  assert.doesNotMatch(RV.svgRavne(RV.nadjiRavnu('V00')), /#d64541/);
});

test('f53: studio: pocetna scena, pracenje u crtezu, dugme Vrati pocetni crtez, upozorenje u koracima, veze na V18', () => {
  const app = procitaj('studio/app.js'), html = procitaj('studio/index.html'), up = procitaj('studio/uputstvo.html'), css = procitaj('studio/studio.css');
  assert.match(app, /if \(!d && S\.v && S\.v\.pocetak\) S\.ent = RV\.pocetnaScena\(S\.v\);/);
  assert.match(app, /KOR\.pratiBrisanja\(S\.pracenje, ev, podaci\)/);
  assert.match(app, /pracenje: S\.pracenje/);
  assert.match(app, /\$\('vratiScenu'\)\.onclick/);
  assert.match(html, /id="vratiScenu"[^>]*hidden/);
  assert.match(html, /href="\.\/\?vezba=V18"/);
  assert.match(up, /href="\.\/\?vezba=V18"/);
  assert.match(css, /\.korak-upozorenje/);
  // paket: crtez posle vezbe ulazi u .cadpack kao i svaki drugi (oznake Z.. su obicne oznake objekata)
  const st = studio();
  okvir(st.M, ...W1); st.M.predaj('E'); okvir(st.M, ...C2); st.M.predaj('E');
  const pred = PK.predatoIzEntiteta(st.S.ent);
  assert.equal(pred.nacrt.vidljive.length, 9);
  assert.equal(pred.nacrt.lukovi.vidljive.length, 2);
  assert.equal(pred.nacrt.ose.length, 0);
});

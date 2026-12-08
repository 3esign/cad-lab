'use strict';
// F50 (08.12.2026): (1) "Proveri" prepoznaje tacan oblik na pogresnom sloju (snimak sa casa: cela plocica V00 nacrtana
// na sloju Ose dala je 0 / 100 i poruku koja ne kaze razlog); (2) izbor objekata bez komande: klik, okvir sleva nadesno
// (Window) i zdesna nalevo (Crossing), pa komanda, Delete ili sloj; (3) koraci vezbe u panelu Zadatak sa kvacicama iz ocene.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const K = require('../studio/komande.js');
const G = require('../katalog/grader.js');
const KOR = require('../katalog/koraci.js');
const RV = require('../katalog/vezbe-ravne.js');
const P = require('../katalog/projekcije.js');
const PK = require('../predaja/cadpack.js');
const { VEZBE } = require('../katalog/vezbe.js');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const T = (x, y) => ({ x, y });

function studio(sloj = 'VIDLJIVE') {
  const S = { ent: [], undo: [], nextId: 1, sloj, pogled: 'nacrt', kursor: { x: 0, y: 0 }, ortho: false, kom: null };
  const trag = { dnevnik: [], poruke: [] };
  const M = K.motor(S, { zapisi: (ev, d) => trag.dnevnik.push({ ev, ...d }), poruka: (t) => trag.poruke.push(t), sacuvaj() {}, zum() {}, tolerancija: () => 2 });
  const kucaj = (niz) => { for (const u of niz) M.predaj(u); };
  return { S, M, trag, kucaj };
}
const ocena = (v, S) => G.oceni(RV.ocekivanoRavne(v).pogledi, PK.predatoIzEntiteta(S.ent));
const stanjeKoraka = (v, S, stanje) => Object.fromEntries(KOR.koraciVezbe(v, RV.ocekivanoRavne(v).pogledi, ocena(v, S), stanje).map((k) => [k.id, k.gotovo]));

/** Plocica V00 nacrtana koracima iz panela (unos iz podataka vezbe; OFFSET i TRIM klikovima), pomerena za (dx, dy). */
function nacrtajPlocicu(st, posleKoraka) {
  const v = RV.nadjiRavnu('V00'), { M, kucaj } = st, k = v.koraci;
  const javi = (i) => posleKoraka && posleKoraka(i);
  kucaj(k[0].unos); javi(0);
  M.predaj('O'); M.predaj('10');
  for (const [a, b] of [[T(50, 0), T(50, 5)], [T(100, 30), T(95, 30)], [T(50, 60), T(50, 55)], [T(0, 30), T(5, 30)]]) { M.tacka(a, 'mis'); M.tacka(b, 'mis'); }
  M.predaj(''); javi(1);
  M.predaj('TR');
  for (const p of [T(5, 10), T(95, 10), T(5, 50), T(95, 50), T(10, 5), T(10, 55), T(90, 5), T(90, 55)]) M.tacka(p, 'mis');
  M.predaj(''); javi(2);
  kucaj(k[3].unos); javi(3);
  kucaj(k[4].unos); javi(4);
  kucaj(k[5].unos); javi(5);
}

// ------------------------------------------------------------------ 1. pogresan sloj
test('f50: cela plocica na sloju Ose: ocena ostaje 0 / 100 (12 i 12), a savet kaze da je oblik tu, na pogresnom sloju', () => {
  const st = studio('OSE'), v = RV.nadjiRavnu('V00');
  nacrtajPlocicu(st);
  // student je crtao dalje od nule, kao na snimku
  st.M.izborKlik(T(200, 200)); st.M.izborKlik(T(-50, -50));
  assert.equal(st.S.izbor.length, 12);
  st.M.predaj('M'); st.M.predaj('0,0'); st.M.predaj('8,29');
  assert.ok(st.S.ent.every((e) => e.layer === 'OSE'));
  const O = RV.ocekivanoRavne(v).pogledi, pred = PK.predatoIzEntiteta(st.S.ent), r = G.oceni(O, pred), q = r.pogledi.nacrt;
  assert.equal(r.poeni, 0);
  assert.equal(G.TIPOVI.reduce((n, t) => n + q[t].nedostaje.length, 0), 12);
  assert.equal(G.TIPOVI.reduce((n, t) => n + q[t].suvisno.length, 0), 12);
  assert.deepEqual(q.pomak, { x: 0, y: 0 }, 'bez konturnih linija ocena poravnava u 0,0 (zato su oznake na snimku bile pomerene)');
  const ps = G.pogresanSloj(O, pred);
  assert.ok(ps.ima);
  const sl = ps.pogledi.nacrt;
  assert.deepEqual(sl.pomak, { x: 8, y: 29 }, 'savet poravnava po okviru svih linija, pa nalazi oblik gde je nacrtan');
  assert.equal(sl.redovnoPoravnanje, false);
  assert.equal(sl.samoSloj, true);
  assert.equal(sl.stavke.length, 1);
  assert.deepEqual([sl.stavke[0].treba, sl.stavke[0].jeste], ['vidljive', 'ose']);
  assert.equal(sl.stavke[0].komadi.length, 12);
  const obim = 2 * (100 + 60) + 2 * (80 + 40) + 2 * Math.PI * (15 + 5 + 5) + Math.PI * 20;
  assert.ok(Math.abs(sl.stavke[0].duzina - obim) < 0.05, `${sl.stavke[0].duzina} != ${obim}`);
});

test('f50: popravka bez ponovnog crtanja: okvir zdesna nalevo, dugme sloja, pa 100 / 100; UNDO vraca sloj', () => {
  const st = studio('OSE'), v = RV.nadjiRavnu('V00');
  nacrtajPlocicu(st);
  st.M.izborKlik(T(130, 90)); st.M.izborKlik(T(-10, -10));   // Crossing preko svega
  assert.equal(st.S.izbor.length, 12);
  assert.equal(st.M.dodeli({ sloj: 'VIDLJIVE' }), 12);
  assert.deepEqual(st.S.izbor, [], 'posle prebacivanja izbor je prazan');
  assert.equal(st.S.sloj, 'OSE', 'sloj za novo crtanje se ne menja, kao u AutoCAD-u');
  assert.ok(st.S.ent.every((e) => e.layer === 'VIDLJIVE'));
  const r = ocena(v, st.S);
  assert.equal(r.poeni, 100); assert.ok(r.tacno);
  assert.equal(G.pogresanSloj(RV.ocekivanoRavne(v).pogledi, PK.predatoIzEntiteta(st.S.ent)).ima, false);
  assert.deepEqual(st.trag.dnevnik[st.trag.dnevnik.length - 1].ev, 'sloj-objekata');
  st.M.ponisti();
  assert.ok(st.S.ent.every((e) => e.layer === 'OSE'), 'jedan UNDO vraca sve objekte na stari sloj');
});

test('f50: tacan crtez nema savet o sloju; nevidljiva ivica nacrtana na sloju Vidljive ga dobija (tri projekcije)', () => {
  for (const v of VEZBE) {
    const O = P.triProjekcije(P.teloZa(v, P.parametriZa(v, '125/26'))).pogledi;
    assert.equal(G.pogresanSloj(O, O).ima, false, v.id + ': tacan crtez');
    const ime = ['nacrt', 'tlocrt', 'bokocrt'].find((p) => O[p].nevidljive.length);
    if (!ime) continue;
    // student je sve ivice tog pogleda nacrtao punom linijom
    const pred = { ...O, [ime]: { ...O[ime], vidljive: [...O[ime].vidljive, ...O[ime].nevidljive], nevidljive: [] } };
    const ps = G.pogresanSloj(O, pred), sl = ps.pogledi[ime];
    assert.ok(sl, v.id + ' ' + ime);
    assert.deepEqual(Object.keys(ps.pogledi), [ime]);
    assert.equal(sl.redovnoPoravnanje, true); assert.equal(sl.samoSloj, true);
    assert.deepEqual(sl.stavke.map((s) => [s.treba, s.jeste]), [['nevidljive', 'vidljive']]);
    const ocekivanaDuzina = G.normalizuj(O[ime].nevidljive).reduce((s, g) => s + g.iv.reduce((t, [a, b]) => t + b - a, 0), 0);
    assert.ok(Math.abs(sl.stavke[0].duzina - ocekivanaDuzina) < 0.05, v.id);
    // ocena se ne menja zbog saveta
    assert.ok(G.oceni(O, pred).poeni < 100);
  }
});

test('f50: savet o sloju ne izmislja: pogresna mera nije pogresan sloj', () => {
  const v = RV.nadjiRavnu('V00'), O = RV.ocekivanoRavne(v).pogledi;
  const st = studio('OSE');
  st.kucaj(['REC', '0,0', '@90,60']);   // pogresna sirina, na sloju Ose
  const ps = G.pogresanSloj(O, PK.predatoIzEntiteta(st.S.ent));
  const sl = ps.pogledi.nacrt;
  assert.ok(sl && sl.samoSloj === false, 'deo ivica se poklapa, ali crtez posle prebacivanja nije gotov');
  assert.ok(sl.stavke[0].duzina < 2 * (100 + 60));
});

// ------------------------------------------------------------------ 2. izbor bez komande
function scenaIzbora() {
  const st = studio(), { kucaj, S } = st;
  kucaj(['L', '2,2', '@6,0', '']);            // S1: cela u okviru (0,0)-(10,10)
  kucaj(['L', '5,5', '@30,0', '']);           // S2: okvir je sece
  kucaj(['L', '40,-5', '@5,0', '']);          // S3: izvan
  kucaj(['L', '8,-6', '@8,8', '']);           // S4: dijagonala ciji opisani pravougaonik zalazi u okvir, a linija ne
  kucaj(['L', '-4,6', '@8,8', '']);           // S5: dijagonala koja sece ugao okvira
  kucaj(['C', '100,100', '20']);              // S6: krug oko okvira (2,2)-(8,8) pomerenog za 100: ne dodiruje ga
  kucaj(['A', 'C', '200,200', '220,200', '200,220']);   // S7: cetvrtina kruga R20
  assert.deepEqual(S.ent.map((e) => e.id), ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7']);
  return st;
}

test('f50: isti okvir sleva nadesno bira samo cele objekte, zdesna nalevo i presecene; presek je na pravoj geometriji', () => {
  let st = scenaIzbora();
  assert.equal(st.M.upit()[0], 'Komanda');
  assert.deepEqual(st.M.izborKlik(T(0, 0)), [], 'klik u prazno je prvi ugao okvira');
  assert.match(st.M.upit()[0], /nadesno Window \(samo celi objekti\), nalevo Crossing \(i presečeni\)/);
  assert.deepEqual(st.M.prozor(T(10, 10)), { a: T(0, 0), b: T(10, 10), presecanje: false });
  assert.deepEqual(st.M.uProzoruSada(T(10, 10)), ['S1'], 'zivo isticanje: sta bi okvir sada izabrao');
  st.M.izborKlik(T(10, 10));
  assert.deepEqual(st.S.izbor, ['S1'], 'Window: samo linija koja je cela unutra');
  assert.match(st.M.upit()[0], /^Izabrano: 1/);
  assert.deepEqual(st.M.upit()[1].map((o) => o[1]), ['E', 'M', 'CO', 'MI']);

  st = scenaIzbora();
  st.M.izborKlik(T(10, 10));
  assert.equal(st.M.prozor(T(0, 0)).presecanje, true);
  assert.deepEqual(st.M.uProzoruSada(T(0, 0)), ['S1', 'S2', 'S5']);
  st.M.izborKlik(T(0, 0));
  assert.deepEqual(st.S.izbor, ['S1', 'S2', 'S5'], 'Crossing: cela, presecena i dijagonala kroz ugao; dijagonala S4 pored okvira ne');
  assert.deepEqual(st.trag.dnevnik.filter((d) => d.ev === 'prozor').map((d) => d.presecanje), [true]);

  // krug i luk: okvir unutar kruga ne dodiruje krug; okvir preko luka ga sece
  st = scenaIzbora();
  st.M.izborKlik(T(108, 108)); st.M.izborKlik(T(102, 102));
  assert.deepEqual(st.S.izbor, [], 'Crossing unutar kruga: krug nije presecen');
  assert.match(st.trag.poruke[st.trag.poruke.length - 1], /Presecanje: nijedan objekat/);
  st.M.izborKlik(T(218, 218)); st.M.izborKlik(T(210, 210));
  assert.deepEqual(st.S.izbor, ['S7'], 'Crossing preko luka (tacka 214.1,214.1 je na luku)');
  st.M.prekini(true);
  assert.deepEqual(st.S.izbor, [], 'Esc bez komande skida izbor');
  st.M.izborKlik(T(210, 210)); st.M.izborKlik(T(218, 218));
  assert.deepEqual(st.S.izbor, [], 'isti okvir sleva nadesno: luk nije ceo u njemu');
  st.M.izborKlik(T(195, 195)); st.M.izborKlik(T(225, 225));
  assert.deepEqual(st.S.izbor, ['S7'], 'Window oko celog luka');
});

test('f50: klik bira objekat, Shift skida, dodir na izabran objekat ga skida; okvir dodaje u postojeci izbor', () => {
  const st = scenaIzbora(), { M, S } = st;
  assert.deepEqual(M.izborKlik(T(4, 2)), ['S1']);
  M.izborKlik(T(42, -5));
  assert.deepEqual(S.izbor, ['S1', 'S3']);
  M.izborKlik(T(4, 2));
  assert.deepEqual(S.izbor, ['S1', 'S3'], 'ponovni klik misem ne menja izbor');
  M.izborKlik(T(4, 2), { ukloni: true });
  assert.deepEqual(S.izbor, ['S3'], 'Shift + klik skida');
  M.izborKlik(T(42, -5), { prebaci: true });
  assert.deepEqual(S.izbor, [], 'dodir na izabran objekat ga skida');
  M.izborKlik(T(42, -5), { prebaci: true });
  M.izborKlik(T(0, 0), { prebaci: true }); M.izborKlik(T(10, 10), { prebaci: true });
  assert.deepEqual(S.izbor, ['S3', 'S1'], 'okvir dodaje u izbor');
});

test('f50: izabrano pa komanda (kao PICKFIRST): E brise odmah, M preskace korak izbora, crtanje skida izbor', () => {
  let st = scenaIzbora();
  st.M.izborKlik(T(10, 10)); st.M.izborKlik(T(0, 0));
  st.M.predaj('E');
  assert.deepEqual(st.S.ent.map((e) => e.id), ['S3', 'S4', 'S6', 'S7']);
  assert.equal(st.S.kom, null, 'ERASE sa izabranim objektima se zavrsava odmah');
  assert.deepEqual(st.S.izbor, []);
  assert.equal(st.trag.poruke[st.trag.poruke.length - 1], 'Obrisano objekata: 3.');
  st.M.ponisti();
  assert.equal(st.S.ent.length, 7, 'jedan UNDO vraca sve obrisano');

  st = scenaIzbora();
  st.M.izborKlik(T(4, 2));
  st.M.predaj('M');
  assert.equal(st.M.upit()[0], 'Bazna tačka', 'MOVE ne pita ponovo za objekte');
  st.M.predaj('0,0'); st.M.predaj('0,50');
  assert.deepEqual(st.S.ent[0].p1, T(2, 52));
  assert.deepEqual(st.S.ent[1].p1, T(5, 5), 'pomeren je samo izabrani objekat');

  st = scenaIzbora();
  st.M.izborKlik(T(4, 2)); st.M.izborKlik(T(0, -20));
  assert.ok(st.S.prozorIzbora);
  st.M.predaj('L');
  assert.deepEqual([st.S.izbor, st.S.prozorIzbora], [[], null], 'komanda crtanja skida izbor i okvir koji ceka');
  assert.equal(st.M.biraSada(), false);
  assert.equal(st.M.pocniProzor(T(0, 0)), false, 'u LINE prevlacenje ne otvara okvir');
  assert.deepEqual(st.M.izborKlik(T(4, 2)), [], 'dok komanda traje, klik ide komandi');
});

test('f50: okvir prevlacenjem: bez komande, u koraku izbora i u ERASE; komanda bez prethodnog izbora radi kao pre', () => {
  let st = scenaIzbora();
  assert.equal(st.M.biraSada(), true);
  assert.equal(st.M.pocniProzor(T(10, 10)), true);
  assert.equal(st.M.pocniProzor(T(1, 1)), false, 'okvir vec ceka suprotan ugao');
  st.M.izborKlik(T(0, 0));
  assert.deepEqual(st.S.izbor, ['S1', 'S2', 'S5']);

  st = scenaIzbora();
  st.M.predaj('E');
  assert.equal(st.M.upit()[0], 'Izaberi objekat za brisanje ili ugao prozora (↵ kraj)');
  assert.equal(st.M.pocniProzor(T(0, 0)), true);
  assert.equal(st.M.upit()[0], 'Suprotan ugao prozora');
  st.M.tacka(T(10, 10), 'mis-okvir');
  assert.deepEqual(st.S.ent.map((e) => e.id), ['S2', 'S3', 'S4', 'S5', 'S6', 'S7'], 'Window u ERASE brise samo celu liniju');

  st = scenaIzbora();
  st.M.predaj('CO');
  assert.equal(st.M.upit()[0], 'Izaberi objekte ili ugao prozora (↵ kad završiš)');
  assert.equal(st.M.pocniProzor(T(10, 10)), true);
  st.M.tacka(T(0, 0), 'mis-okvir');
  assert.deepEqual(st.S.kom.izbor, ['S1', 'S2', 'S5']);
});

test('f50: dugme sloja i pogleda nad izborom: kota ostaje na sloju KOTE, pogled prelazi na sve izabrano', () => {
  const st = studio(), { M, S, kucaj } = st;
  kucaj(['REC', '0,0', '@40,20']);
  M.predaj('DLI'); M.tacka(T(0, 0), 'mis'); M.tacka(T(40, 0), 'mis'); M.tacka(T(20, -8), 'mis');
  assert.equal(S.ent.filter((e) => e.type === 'DIMENSION').length, 1);
  M.izborKlik(T(60, 30)); M.izborKlik(T(-10, -20));
  assert.equal(S.izbor.length, 5);
  assert.equal(M.dodeli({ sloj: 'NEVIDLJIVE' }), 4);
  assert.deepEqual(S.ent.map((e) => e.layer), ['NEVIDLJIVE', 'NEVIDLJIVE', 'NEVIDLJIVE', 'NEVIDLJIVE', 'KOTE']);
  M.izborKlik(T(60, 30)); M.izborKlik(T(-10, -20));
  assert.equal(M.dodeli({ pogled: 'tlocrt' }), 5);
  assert.ok(S.ent.every((e) => e.pogled === 'tlocrt'));
  assert.equal(M.dodeli({ sloj: 'OSE' }), 0, 'bez izbora nema promene');
  assert.deepEqual(st.trag.dnevnik.filter((d) => /-objekata$/.test(d.ev)).map((d) => [d.ev, d.ids.length]), [['sloj-objekata', 4], ['pogled-objekata', 5]]);
});

// ------------------------------------------------------------------ 3. koraci vezbe
test('f50: V00: koraci iz panela, istim redom, dobijaju kvacicu jedan po jedan i daju 100 / 100', () => {
  const v = RV.nadjiRavnu('V00'), st = studio();
  const ids = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6'];
  assert.ok(ids.every((id) => stanjeKoraka(v, st.S)[id] === false), 'prazan crtez: nijedan korak nije gotov');
  const ocekivano = [
    [true, false, false, false, false, false],   // spoljna ivica
    [true, true, false, false, false, false],    // OFFSET: okvir je tu, prepusti jos nisu odseceni
    [true, true, true, false, false, false],     // TRIM
    [true, true, true, true, false, false],      // otvor Ø30
    [true, true, true, true, true, false],       // dva otvora R5
    [true, true, true, true, true, true],        // rucka
  ];
  nacrtajPlocicu(st, (i) => {
    const s = stanjeKoraka(v, st.S);
    assert.deepEqual(ids.map((id) => s[id]), ocekivano[i], 'posle koraka ' + (i + 1));
    assert.equal(s.proveri, i === 5, 'Proveri je gotov tek na kraju');
    // prepusti posle OFFSET-a su visak, pa korak "Bez viška" ceka TRIM
    assert.equal(s.visak, i !== 1, 'visak posle koraka ' + (i + 1));
  });
  const r = ocena(v, st.S);
  assert.equal(r.poeni, 100); assert.ok(r.tacno);
  assert.equal(st.S.ent.length, 12);
  // korak vezbanja nema proveru; predaja zavisi od potvrde servera
  const koraci = KOR.koraciVezbe(v, RV.ocekivanoRavne(v).pogledi, r, { poslato: false });
  assert.deepEqual(koraci.map((k) => k.id), ['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7', 'visak', 'proveri', 'predaja']);
  assert.equal(koraci[6].gotovo, null); assert.equal(koraci[6].vezbanje, true);
  assert.equal(koraci[9].gotovo, false);
  assert.equal(KOR.koraciVezbe(v, RV.ocekivanoRavne(v).pogledi, r, { poslato: true })[9].gotovo, true);
  // vezbanje iz panela: pravougaonik pored je visak dok se ne obrise okvirom
  st.kucaj(['REC', '120,0', '@40,60']);
  assert.equal(stanjeKoraka(v, st.S).visak, false);
  assert.equal(stanjeKoraka(v, st.S).k3, true, 'pravougaonik pored plocice ne kvari korak TRIM');
  st.M.izborKlik(T(115, -5)); st.M.izborKlik(T(165, 65));
  assert.equal(st.S.izbor.length, 4, 'Window levo ispod pa desno iznad bira samo pravougaonik');
  st.M.predaj('E');
  assert.equal(ocena(v, st.S).poeni, 100);
});

test('f50: V20: koraci iz panela (unos iz podataka vezbe, TRIM klikovima) daju 100 / 100', () => {
  const v = RV.nadjiRavnu('V20'), st = studio(), k = v.koraci;
  const ids = k.map((_, i) => 'k' + (i + 1));
  const gotovi = () => ids.filter((id) => stanjeKoraka(v, st.S)[id]);
  st.kucaj(k[0].unos); assert.deepEqual(gotovi(), ['k1']);
  st.kucaj(k[1].unos); assert.deepEqual(gotovi(), ['k1', 'k2']);
  st.kucaj(k[2].unos); assert.deepEqual(gotovi(), ['k1', 'k2', 'k3']);
  st.M.predaj('TR'); st.M.tacka(T(395, 0), 'mis'); st.M.tacka(T(395, 30), 'mis'); st.M.predaj('');
  assert.deepEqual(gotovi(), ['k1', 'k2', 'k3', 'k4']);
  st.kucaj(k[4].unos); st.kucaj(k[5].unos); st.kucaj(k[6].unos);
  assert.deepEqual(gotovi(), ids);
  const r = ocena(v, st.S);
  assert.equal(r.poeni, 100, JSON.stringify(r.pogledi.nacrt.vidljive));
  assert.deepEqual([stanjeKoraka(v, st.S).visak, stanjeKoraka(v, st.S).proveri], [true, true]);
});

test('f50: tekst koraka sa unosom je tacno taj unos; svaki korak ravne vezbe ima naslov i opis', () => {
  assert.equal(KOR.tekstUnosa(['C', '20,30', '5', '', '80,30', '5']), '`C` ↵ `20,30` ↵ `5` ↵ ↵ `80,30` ↵ `5` ↵');
  for (const v of RV.RAVNE) {
    const O = RV.ocekivanoRavne(v).pogledi, koraci = KOR.koraciVezbe(v, O, null, {});
    assert.ok(v.koraci.length >= (v.pocetak ? 2 : 6), v.id);   // F53: vezba izbora V18 ima dva zadatka, vezbe crtanja bar sest koraka
    v.koraci.forEach((k, i) => {
      assert.ok(k.naslov && (k.unos || k.kako), `${v.id} korak ${i + 1}`);
      if (k.unos) assert.ok(koraci[i].kako.startsWith(KOR.tekstUnosa(k.unos)), `${v.id} korak ${i + 1}`);
      if (k.deo) {
        for (const j of k.deo.linije || []) assert.ok(O.nacrt.vidljive[j], `${v.id} korak ${i + 1}: linija ${j} postoji`);
        for (const j of k.deo.lukovi || []) assert.ok(O.nacrt.lukovi.vidljive[j], `${v.id} korak ${i + 1}: luk ${j} postoji`);
      }
      assert.equal(koraci[i].gotovo, null, 'bez ocene nema kvacica');
    });
    // svaka ocekivana linija i svaki luk pripadaju bar jednom koraku (F53: V18 nista ne crta; njen pokrivac je u f53, visak + ostaje = scena)
    if (v.pocetak) continue;
    const linije = new Set(v.koraci.flatMap((k) => (k.deo && k.deo.linije) || [])), lukovi = new Set(v.koraci.flatMap((k) => (k.deo && k.deo.lukovi) || []));
    assert.equal(linije.size, O.nacrt.vidljive.length, v.id + ': sve linije su u koracima');
    assert.equal(lukovi.size, O.nacrt.lukovi.vidljive.length, v.id + ': svi lukovi su u koracima');
  }
});

test('f50: tri projekcije: koraci se izvode iz ocekivanih pogleda i prate ocenu, za svih 17 vezbi', () => {
  assert.equal(VEZBE.length, 17);
  const prazan = () => ({ vidljive: [], nevidljive: [], ose: [], lukovi: { vidljive: [], nevidljive: [] } });
  for (const v of VEZBE) {
    const O = P.triProjekcije(P.teloZa(v, P.parametriZa(v, '125/26'))).pogledi;
    const bez = KOR.koraciVezbe(v, O, G.oceni(O, { nacrt: prazan(), tlocrt: prazan(), bokocrt: prazan() }), { poslato: false });
    assert.ok(bez.every((k) => k.gotovo === false), v.id + ': prazan crtez, nista nije gotovo');
    // po jedan korak za svaki pogled i sloj koji vezba trazi
    for (const ime of ['nacrt', 'tlocrt', 'bokocrt']) for (const tip of G.TIPOVI) {
      const b = G.brojKomada(O[ime], tip), trazi = b.linija + b.krugova + b.lukova > 0;
      assert.equal(bez.filter((k) => k.id === `${ime}-${tip}`).length, trazi ? 1 : 0, `${v.id} ${ime} ${tip}`);
    }
    // opis nosi stvarne mere okvira pogleda
    for (const ime of ['nacrt', 'tlocrt', 'bokocrt']) {
      const m = G.merePogleda(O[ime]), k = bez.find((x) => x.id === `${ime}-vidljive`);
      assert.ok(k.kako.includes(`${m.sirina} × ${m.visina} mm`), `${v.id} ${ime}: ${k.kako}`);
      assert.ok(k.kako.includes(P.NAZIVI_POGLEDA[ime]));
      // REC se predlaze samo kad je spoljna kontura zaista pun pravougaonik
      assert.equal(/`REC`/.test(k.kako), KOR.konturaJePravougaonik(O[ime]), `${v.id} ${ime}`);
    }
    // nacrtan samo prednji izgled, i to samo vidljive ivice
    const samoNacrt = { nacrt: { ...prazan(), vidljive: O.nacrt.vidljive, lukovi: { vidljive: (O.nacrt.lukovi && O.nacrt.lukovi.vidljive) || [], nevidljive: [] } }, tlocrt: prazan(), bokocrt: prazan() };
    const deo = KOR.koraciVezbe(v, O, G.oceni(O, samoNacrt), {});
    assert.deepEqual(deo.filter((k) => k.gotovo && k.id !== 'visak').map((k) => k.id), ['nacrt-vidljive'], v.id);
    // ceo tacan crtez: sve je gotovo, predaja ceka potvrdu
    const sve = KOR.koraciVezbe(v, O, G.oceni(O, O), { poslato: false });
    assert.deepEqual(sve.filter((k) => !k.gotovo).map((k) => k.id), ['predaja'], v.id);
  }
});

test('f50: REC se predlaze za pun pravougaonik, LINE za konturu sa stepenikom', () => {
  const O = (id) => { const v = VEZBE.find((x) => x.id === id); return P.triProjekcije(P.teloZa(v, P.parametriZa(v, '125/26'))).pogledi; };
  assert.equal(KOR.konturaJePravougaonik(O('V01').nacrt), true, 'kvadar spreda');
  assert.equal(KOR.konturaJePravougaonik(O('V02').nacrt), false, 'L-profil spreda ima stepenik');
  assert.equal(KOR.mnozina(1, ['a', 'b', 'c']), 'a'); assert.equal(KOR.mnozina(3, ['a', 'b', 'c']), 'b');
  assert.equal(KOR.mnozina(5, ['a', 'b', 'c']), 'c'); assert.equal(KOR.mnozina(11, ['a', 'b', 'c']), 'c'); assert.equal(KOR.mnozina(22, ['a', 'b', 'c']), 'b');
});

// ------------------------------------------------------------------ 4. stranica studija
test('f50: studio: panel koraka i izbora, savet o sloju u oceni, okvir bez komande, bundle svez', () => {
  const html = procitaj('studio/index.html'), app = procitaj('studio/app.js'), css = procitaj('studio/studio.css');
  for (const id of ['zadatakKoraci', 'koraciLista', 'koraciBroj', 'izborPomoc', 'korakSada', 'korakSadaNaslov', 'korakSadaKako', 'sviKoraci']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(html.indexOf('id="korakSada"') < html.indexOf('id="zadatakSvg"'), 'sledeci korak je iznad crteza zadatka (vidi se bez skrolovanja)');
  assert.match(html, /<b>Window<\/b>: sleva nadesno, plav pun okvir/);
  assert.match(html, /<b>Crossing<\/b>: zdesna nalevo, zelen isprekidan okvir/);
  assert.ok(html.indexOf('id="zadatakSvg"') < html.indexOf('id="zadatakKoraci"'), 'koraci su ispod crteza zadatka');
  assert.match(app, /function crtezIzmenjen\(\) \{\n    osveziKorake\(\);/, 'koraci se osvezavaju posle svake izmene crteza');
  assert.ok(app.includes('G.pogresanSloj(S.ocekivano, predato())'));
  assert.ok(app.includes("else izborKlik(uSvet(tackaEkrana(ev)));"), 'klik bez komande bira');
  assert.ok(app.includes("if (ev.key === 'Delete')"));
  assert.ok(app.includes("for (const vrsta of ['visak', 'nedostaje', 'sloj'])"));
  for (const k of ['.korak.gotov', '.korak.sledeci', '.leg-sl', '.ocena-sloj-kako']) assert.ok(css.includes(k), k);
  const B = require('../tools/build-studio.js');
  assert.ok(B.MODULI.includes('katalog/koraci.js'));
  assert.ok(B.MODULI.indexOf('katalog/projekcije.js') < B.MODULI.length && B.MODULI.includes('katalog/grader.js'));
  const kod = fs.readFileSync(path.join(root, 'studio', 'cadlab.bundle.js'), 'utf8');
  for (const rel of ['katalog/koraci.js', 'katalog/grader.js', 'katalog/vezbe-ravne.js', 'studio/komande.js']) {
    assert.ok(kod.includes(fs.readFileSync(path.join(root, rel), 'utf8')), 'bundle je zastareo (' + rel + '): node tools/build-studio.js');
  }
  const g = {}; vm.createContext(g); vm.runInContext(kod.replace('typeof window !== "undefined" ? window : globalThis', 'globalThis'), g);
  const koraci = g.cadlab.require('katalog/koraci.js').koraciVezbe(g.cadlab.require('katalog/vezbe-ravne.js').RAVNE[0], RV.ocekivanoRavne(RV.RAVNE[0]).pogledi, null, {});
  assert.equal(koraci.length, 10);
  assert.equal(html.match(/cadlab\.bundle\.js\?v=([\w]+)/)[1], B.verzija(), 'oznaka verzije u index.html odgovara fajlovima');
});

test('f50: uputstvo objasnjava izbor okvirom i pogresan sloj', () => {
  const u = procitaj('studio/uputstvo.html');
  assert.ok(u.includes('id="izbor"'));
  assert.match(u, /Window/); assert.match(u, /Crossing/);
  assert.match(u, /pogrešnom sloju/);
});
